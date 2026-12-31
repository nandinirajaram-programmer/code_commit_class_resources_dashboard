# Class resources Lambda

This Lambda uses the API Gateway HTTP API payload format 2.0 and the routes
configured in `../README.md`. Paste `lambda_function.py` into the Lambda
console's `lambda_function.py` editor, and set the handler to
`lambda_function.lambda_handler`.

The function expects these environment variables:

| Name | Value |
| --- | --- |
| `BUCKET_NAME` | `class-resources-dashboard-learnitpython` |
| `TABLE_NAME` | `ClassResourcesTableDynamoDB` |
| `INDEX_NAME` | `classId-uploadedAt-v2-index` |
| `CLASS_ID` | `default` |
| `TEACHERS_GROUP` | `Teachers` |
| `MAX_UPLOAD_BYTES` | `26214400` |

The DynamoDB table must have partition key `resourceId` (String) and a global
secondary index named by `INDEX_NAME`, with partition key `classId` (String),
sort key `uploadedAt` (String), and projection `All`.

The Lambda execution role needs CloudWatch logging and these data actions:
- S3 object actions `s3:PutObject`, `s3:HeadObject`, `s3:GetObject`, and `s3:DeleteObject` on
  `arn:aws:s3:::class-resources-dashboard-learnitpython/resources/*`.
- DynamoDB actions `GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, and
  `Query` on the table and its index.

Uploads use short-lived S3 presigned POST forms with a 25 MiB size limit.
Metadata starts as `PENDING` and becomes `READY` only after the completion
route checks the uploaded S3 object. Student list and download routes expose
only `READY` resources. Teacher routes also verify the `Teachers` Cognito
group claim in addition to API Gateway JWT authorization.

`POST /uploads` requires a `classDate` in `YYYY-MM-DD` format. This is the date
of the class the teacher selects, not the date the resource is uploaded. PDF,
CSV, PowerPoint, notebook, and ZIP files are accepted. To upload several files
for one class date through Postman, zip them on the computer first and upload
that ZIP as one resource; the Lambda stores it as-is and does not extract it.

The browser must upload with the fields returned by `POST /uploads`, then call
the completion route. The Lambda code does not receive file bytes. The browser
must request a download URL and navigate to it to download a resource.
