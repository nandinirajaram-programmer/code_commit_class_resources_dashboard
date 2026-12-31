import base64
import json
import logging
import os
import re
import uuid
from datetime import datetime, timezone
from urllib.parse import quote

import boto3
from botocore.exceptions import ClientError
from boto3.dynamodb.conditions import Attr, Key


LOGGER = logging.getLogger()
LOGGER.setLevel(logging.INFO)

REGION = os.environ.get("AWS_REGION", "ap-south-1")
BUCKET_NAME = os.environ["BUCKET_NAME"]
TABLE_NAME = os.environ["TABLE_NAME"]
INDEX_NAME = os.environ["INDEX_NAME"]
CLASS_ID = os.environ["CLASS_ID"]
TEACHERS_GROUP = os.environ.get("TEACHERS_GROUP", "Teachers")
STUDENTS_GROUP = os.environ.get("STUDENTS_GROUP", "Students")
MAX_UPLOAD_BYTES = int(os.environ.get("MAX_UPLOAD_BYTES", "26214400"))
UPLOAD_URL_TTL_SECONDS = 300
DOWNLOAD_URL_TTL_SECONDS = 300
PAGE_SIZE = 100
ALLOWED_ORIGINS = {
    "http://localhost:4200",
    "https://class-resources-dashboard-angular.amplify.app",
}

s3 = boto3.client("s3", region_name=REGION)
table = boto3.resource("dynamodb", region_name=REGION).Table(TABLE_NAME)

CONTENT_TYPES_BY_EXTENSION = {
    ".csv": {"text/csv"},
    ".pdf": {"application/pdf"},
    ".ppt": {"application/vnd.ms-powerpoint"},
    ".pptx": {
        "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    },
    ".ipynb": {"application/json", "application/x-ipynb+json"},
    ".zip": {"application/zip", "application/x-zip-compressed"},
}
ALLOWED_CATEGORIES = {
    "Class Resource",
    "Assignment",
    "Project",
    "Additional Resource",
}


class ApiError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def _response(status_code: int, body: object = None) -> dict:
    return {
        "statusCode": status_code,
        "headers": {"content-type": "application/json"},
        "body": "" if body is None else json.dumps(body),
        "isBase64Encoded": False,
    }


def _cors_response(event: dict, response: dict) -> dict:
    headers = event.get("headers", {})
    origin = next(
        (value for name, value in headers.items() if name.lower() == "origin"),
        None,
    )
    if origin in ALLOWED_ORIGINS:
        response["headers"].update(
            {
                "access-control-allow-origin": origin,
                "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
                "access-control-allow-headers": "authorization,content-type",
                "vary": "Origin",
            }
        )
    return response


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace(
        "+00:00", "Z"
    )


def _body(event: dict) -> dict:
    raw_body = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        raw_body = base64.b64decode(raw_body).decode("utf-8")
    try:
        body = json.loads(raw_body)
    except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as error:
        raise ApiError(400, "Request body must be valid JSON.") from error
    if not isinstance(body, dict):
        raise ApiError(400, "Request body must be a JSON object.")
    return body


def _claims(event: dict) -> dict:
    return (
        event.get("requestContext", {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    )


def _require_groups(event: dict, allowed_groups: set[str], message: str) -> str:
    claims = _claims(event)
    groups = claims.get("cognito:groups", [])
    if isinstance(groups, str):
        try:
            decoded_groups = json.loads(groups)
        except json.JSONDecodeError:
            decoded_groups = groups.strip().strip("[]")
            groups = [
                group.strip().strip("'\"")
                for group in decoded_groups.split(",")
                if group.strip()
            ]
        else:
            groups = (
                decoded_groups
                if isinstance(decoded_groups, list)
                else [decoded_groups]
            )
    elif not isinstance(groups, list):
        groups = []
    if not allowed_groups.intersection(groups):
        LOGGER.warning(
            "Access denied: expected one of %r; received cognito:groups=%r.",
            sorted(allowed_groups),
            groups,
        )
        raise ApiError(403, message)
    subject = claims.get("sub")
    if not subject:
        raise ApiError(401, "A valid Cognito user identity is required.")
    return subject


def _require_teacher(event: dict) -> str:
    return _require_groups(event, {TEACHERS_GROUP}, "Teacher group membership is required.")


def _require_resource_viewer(event: dict) -> str:
    return _require_groups(
        event,
        {STUDENTS_GROUP, TEACHERS_GROUP},
        "Student or teacher group membership is required.",
    )


def _required_string(body: dict, name: str, max_length: int) -> str:
    value = body.get(name)
    if not isinstance(value, str) or not value.strip():
        raise ApiError(400, f"'{name}' is required.")
    value = value.strip()
    if len(value) > max_length:
        raise ApiError(400, f"'{name}' must be {max_length} characters or fewer.")
    return value


def _required_class_date(body: dict) -> str:
    value = _required_string(body, "classDate", 10)
    try:
        parsed_date = datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError as error:
        raise ApiError(
            400, "'classDate' must be a valid date in YYYY-MM-DD format."
        ) from error
    if parsed_date.isoformat() != value:
        raise ApiError(400, "'classDate' must be a valid date in YYYY-MM-DD format.")
    return value


def _normalize_filename(value: str) -> str:
    filename = value.replace("\\", "/").split("/")[-1]
    filename = re.sub(r"[^A-Za-z0-9._ -]", "_", filename).strip(" .")
    if not filename or len(filename) > 180:
        raise ApiError(400, "A valid filename of at most 180 characters is required.")
    return filename


def _resource_item(resource_id: str) -> dict:
    result = table.get_item(Key={"resourceId": resource_id}, ConsistentRead=True)
    item = result.get("Item")
    if not item or item.get("classId") != CLASS_ID:
        raise ApiError(404, "Resource not found.")
    return item


def _resource_response(item: dict) -> dict:
    return {
        "key": item["resourceId"],
        "filename": item["filename"],
        "title": item["title"],
        "description": item.get("description", ""),
        "category": item["category"],
        "uploaded_date": item["uploadedAt"][:10],
        "class_date": item.get("classDate", item["uploadedAt"][:10]),
    }


def _create_upload(event: dict) -> dict:
    subject = _require_teacher(event)
    body = _body(event)
    title = _required_string(body, "title", 120)
    description = body.get("description", "")
    if not isinstance(description, str):
        raise ApiError(400, "'description' must be a string.")
    description = description.strip()
    if len(description) > 500:
        raise ApiError(400, "'description' must be 500 characters or fewer.")
    category = _required_string(body, "category", 40)
    if category not in ALLOWED_CATEGORIES:
        raise ApiError(
            400,
            "Category must be Class Resource, Assignment, Project, or Additional Resource.",
        )
    class_date = _required_class_date(body)

    filename = _normalize_filename(_required_string(body, "filename", 255))
    extension = os.path.splitext(filename)[1].lower()
    content_type = _required_string(body, "contentType", 100).lower()
    if content_type not in CONTENT_TYPES_BY_EXTENSION.get(extension, set()):
        raise ApiError(400, "The file extension and content type are not supported.")

    file_size = body.get("fileSize")
    if isinstance(file_size, bool) or not isinstance(file_size, int) or file_size <= 0:
        raise ApiError(400, "fileSize must be a positive integer.")
    if file_size > MAX_UPLOAD_BYTES:
        raise ApiError(413, "File exceeds the maximum upload size of 25 MiB.")

    resource_id = str(uuid.uuid4())
    uploaded_at = _now()
    object_key = f"resources/{CLASS_ID}/{resource_id}"
    table.put_item(
        Item={
            "resourceId": resource_id,
            "classId": CLASS_ID,
            "uploadedAt": uploaded_at,
            "classDate": class_date,
            "title": title,
            "description": description,
            "category": category,
            "filename": filename,
            "contentType": content_type,
            "fileSize": file_size,
            "s3Key": object_key,
            "status": "PENDING",
            "createdBy": subject,
        },
        ConditionExpression="attribute_not_exists(resourceId)",
    )

    upload = s3.generate_presigned_post(
        Bucket=BUCKET_NAME,
        Key=object_key,
        Fields={"Content-Type": content_type},
        Conditions=[
            {"Content-Type": content_type},
            ["content-length-range", 1, MAX_UPLOAD_BYTES],
        ],
        ExpiresIn=UPLOAD_URL_TTL_SECONDS,
    )
    return _response(
        201,
        {
            "resourceId": resource_id,
            "upload": upload,
            "expiresIn": UPLOAD_URL_TTL_SECONDS,
        },
    )


def _complete_upload(event: dict) -> dict:
    _require_teacher(event)
    resource_id = event.get("pathParameters", {}).get("resourceId")
    if not resource_id:
        raise ApiError(400, "resourceId is required.")
    try:
        item = _resource_item(resource_id)
    except ClientError as error:
        LOGGER.exception("Unable to read the resource metadata for %s.", resource_id)
        raise ApiError(502, "The resource metadata service is unavailable.") from error
    if item.get("status") == "READY":
        return _response(200, _resource_response(item))
    if item.get("status") != "PENDING":
        raise ApiError(409, "Resource is not awaiting upload.")

    try:
        uploaded_object = s3.head_object(Bucket=BUCKET_NAME, Key=item["s3Key"])
    except ClientError as error:
        error_code = error.response.get("Error", {}).get("Code")
        if error_code in {"404", "NoSuchKey", "NotFound"}:
            raise ApiError(409, "The file has not been uploaded to S3 yet.") from error
        LOGGER.exception("Unable to verify the uploaded S3 object for %s.", resource_id)
        raise ApiError(
            502,
            "S3 upload verification is unavailable. Check the Lambda S3 permissions.",
        ) from error

    actual_size = uploaded_object.get("ContentLength", 0)
    actual_type = uploaded_object.get("ContentType", "").lower()
    if actual_size <= 0 or actual_size > MAX_UPLOAD_BYTES:
        raise ApiError(400, "Uploaded file size is outside the allowed range.")
    if actual_type != item["contentType"]:
        raise ApiError(400, "Uploaded file content type does not match the request.")

    completed_at = _now()
    try:
        table.update_item(
            Key={"resourceId": resource_id},
            UpdateExpression="SET #status = :ready, completedAt = :completed, fileSize = :size",
            ConditionExpression="classId = :class_id AND #status = :pending",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={
                ":ready": "READY",
                ":pending": "PENDING",
                ":completed": completed_at,
                ":size": actual_size,
                ":class_id": CLASS_ID,
            },
        )
    except ClientError as error:
        error_code = error.response.get("Error", {}).get("Code")
        if error_code == "ConditionalCheckFailedException":
            raise ApiError(409, "The upload was already completed or changed.") from error
        LOGGER.exception("Unable to mark resource %s ready.", resource_id)
        raise ApiError(
            502,
            "The resource metadata service is unavailable. Check the Lambda DynamoDB permissions.",
        ) from error
    item["status"] = "READY"
    item["fileSize"] = actual_size
    return _response(200, _resource_response(item))


def _list_resources(event: dict) -> dict:
    _require_resource_viewer(event)
    resources = []
    query_args = {
        "IndexName": INDEX_NAME,
        "KeyConditionExpression": Key("classId").eq(CLASS_ID),
        "FilterExpression": Attr("status").eq("READY"),
        "ScanIndexForward": False,
        "Limit": PAGE_SIZE,
    }
    while True:
        result = table.query(**query_args)
        resources.extend(_resource_response(item) for item in result.get("Items", []))
        last_key = result.get("LastEvaluatedKey")
        if not last_key:
            break
        query_args["ExclusiveStartKey"] = last_key
    return _response(200, resources)


def _create_download_url(event: dict) -> dict:
    _require_resource_viewer(event)
    resource_id = event.get("pathParameters", {}).get("resourceId")
    if not resource_id:
        raise ApiError(400, "resourceId is required.")
    item = _resource_item(resource_id)
    if item.get("status") != "READY":
        raise ApiError(404, "Resource is not available for download.")

    filename = quote(item["filename"], safe="")
    url = s3.generate_presigned_url(
        "get_object",
        Params={
            "Bucket": BUCKET_NAME,
            "Key": item["s3Key"],
            "ResponseContentDisposition": f"attachment; filename*=UTF-8''{filename}",
            "ResponseContentType": item["contentType"],
        },
        ExpiresIn=DOWNLOAD_URL_TTL_SECONDS,
    )
    return _response(200, {"url": url, "expiresIn": DOWNLOAD_URL_TTL_SECONDS})


def _delete_resource(event: dict) -> dict:
    _require_teacher(event)
    resource_id = event.get("pathParameters", {}).get("resourceId")
    if not resource_id:
        raise ApiError(400, "resourceId is required.")
    item = _resource_item(resource_id)
    s3.delete_object(Bucket=BUCKET_NAME, Key=item["s3Key"])
    table.delete_item(
        Key={"resourceId": resource_id},
        ConditionExpression="classId = :class_id",
        ExpressionAttributeValues={":class_id": CLASS_ID},
    )
    return _response(204)


def lambda_handler(event: dict, _context: object) -> dict:
    try:
        request_context = event.get("requestContext", {})
        method = request_context.get("http", {}).get("method", "")
        route_key = event.get("routeKey", "")

        if method == "OPTIONS":
            return _cors_response(event, _response(204))
        if route_key == "GET /resources":
            return _cors_response(event, _list_resources(event))
        if route_key == "POST /uploads":
            return _cors_response(event, _create_upload(event))
        if route_key == "POST /resources/{resourceId}/complete":
            return _cors_response(event, _complete_upload(event))
        if route_key == "GET /resources/{resourceId}/download-url":
            return _cors_response(event, _create_download_url(event))
        if route_key == "DELETE /resources/{resourceId}":
            return _cors_response(event, _delete_resource(event))
        raise ApiError(404, "Route not found.")
    except ApiError as error:
        return _cors_response(
            event,
            _response(error.status_code, {"message": error.message}),
        )
    except Exception:
        request_id = getattr(_context, "aws_request_id", "unknown")
        LOGGER.exception(
            "Unhandled error processing API request (request ID: %s).",
            request_id,
        )
        return _cors_response(event, _response(500, {"message": "Internal server error."}))
