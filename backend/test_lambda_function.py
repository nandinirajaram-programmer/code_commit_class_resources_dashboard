import json
import os
import unittest
from unittest.mock import patch

os.environ.setdefault("BUCKET_NAME", "test-bucket")
os.environ.setdefault("TABLE_NAME", "test-table")
os.environ.setdefault("INDEX_NAME", "classId-uploadedAt-index")
os.environ.setdefault("CLASS_ID", "default")

from backend import lambda_function


class LambdaHandlerTests(unittest.TestCase):
    def test_teacher_route_rejects_missing_teachers_group(self):
        response = lambda_function.lambda_handler(
            {
                "routeKey": "POST /uploads",
                "requestContext": {"http": {"method": "POST"}},
                "body": "{}",
            },
            None,
        )

        self.assertEqual(response["statusCode"], 403)

    def test_teacher_route_accepts_bracketed_group_claim(self):
        response = lambda_function.lambda_handler(
            {
                "routeKey": "POST /uploads",
                "requestContext": {
                    "http": {"method": "POST"},
                    "authorizer": {
                        "jwt": {
                            "claims": {
                                "sub": "teacher-sub",
                                "cognito:groups": "[Teachers]",
                            }
                        }
                    },
                },
                "body": "{}",
            },
            None,
        )

        self.assertEqual(response["statusCode"], 400)
        self.assertIn("title", json.loads(response["body"])["message"])

    def test_upload_route_rejects_invalid_body_after_authorization(self):
        response = lambda_function.lambda_handler(
            {
                "routeKey": "POST /uploads",
                "requestContext": {
                    "http": {"method": "POST"},
                    "authorizer": {
                        "jwt": {
                            "claims": {
                                "sub": "teacher-sub",
                                "cognito:groups": '["Teachers"]',
                            }
                        }
                    },
                },
                "body": "{}",
            },
            None,
        )

        self.assertEqual(response["statusCode"], 400)
        self.assertIn("title", json.loads(response["body"])["message"])

    def test_upload_accepts_zip_and_saves_the_selected_class_date(self):
        body = {
            "title": "Class materials",
            "category": "Assignment",
            "classDate": "2026-12-27",
            "filename": "class-materials.zip",
            "contentType": "application/zip",
            "fileSize": 100,
        }
        event = {
            "routeKey": "POST /uploads",
            "requestContext": {
                "http": {"method": "POST"},
                "authorizer": {
                    "jwt": {
                        "claims": {
                            "sub": "teacher-sub",
                            "cognito:groups": '["Teachers"]',
                        }
                    }
                },
            },
            "body": json.dumps(body),
        }

        with (
            patch.object(lambda_function.table, "put_item") as put_item,
            patch.object(
                lambda_function.s3,
                "generate_presigned_post",
                return_value={"url": "https://s3.example", "fields": {}},
            ),
        ):
            response = lambda_function.lambda_handler(event, None)

        self.assertEqual(response["statusCode"], 201)
        self.assertEqual(put_item.call_args.kwargs["Item"]["classDate"], "2026-12-27")

    def test_upload_accepts_csv_files(self):
        body = {
            "title": "Class data",
            "category": "Assignment",
            "classDate": "2026-12-27",
            "filename": "class-data.csv",
            "contentType": "text/csv",
            "fileSize": 233,
        }
        event = {
            "routeKey": "POST /uploads",
            "requestContext": {
                "http": {"method": "POST"},
                "authorizer": {
                    "jwt": {
                        "claims": {
                            "sub": "teacher-sub",
                            "cognito:groups": '["Teachers"]',
                        }
                    }
                },
            },
            "body": json.dumps(body),
        }

        with (
            patch.object(lambda_function.table, "put_item") as put_item,
            patch.object(
                lambda_function.s3,
                "generate_presigned_post",
                return_value={"url": "https://s3.example", "fields": {}},
            ),
        ):
            response = lambda_function.lambda_handler(event, None)

        self.assertEqual(response["statusCode"], 201)
        self.assertEqual(put_item.call_args.kwargs["Item"]["contentType"], "text/csv")

    def test_upload_rejects_an_invalid_class_date(self):
        body = {
            "title": "Class materials",
            "category": "Assignment",
            "classDate": "2026-02-30",
            "filename": "class-materials.zip",
            "contentType": "application/zip",
            "fileSize": 100,
        }
        event = {
            "routeKey": "POST /uploads",
            "requestContext": {
                "http": {"method": "POST"},
                "authorizer": {
                    "jwt": {
                        "claims": {
                            "sub": "teacher-sub",
                            "cognito:groups": '["Teachers"]',
                        }
                    }
                },
            },
            "body": json.dumps(body),
        }

        with patch.object(lambda_function.table, "put_item") as put_item:
            response = lambda_function.lambda_handler(event, None)

        self.assertEqual(response["statusCode"], 400)
        self.assertIn("classDate", json.loads(response["body"])["message"])
        put_item.assert_not_called()

    def test_public_list_returns_only_ready_resources_from_class_index(self):
        ready_item = {
            "resourceId": "resource-1",
            "filename": "lesson.pdf",
            "title": "Lesson",
            "category": "Assignment",
            "uploadedAt": "2026-12-28T10:00:00Z",
            "classDate": "2026-12-27",
        }
        with patch.object(
            lambda_function.table,
            "query",
            return_value={"Items": [ready_item]},
        ) as query:
            response = lambda_function.lambda_handler(
                {
                    "routeKey": "GET /resources",
                    "requestContext": {"http": {"method": "GET"}},
                },
                None,
            )

        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(
            json.loads(response["body"]),
            [
                {
                    "key": "resource-1",
                    "filename": "lesson.pdf",
                    "title": "Lesson",
                    "category": "Assignment",
                    "uploaded_date": "2026-12-28",
                    "class_date": "2026-12-27",
                }
            ],
        )
        self.assertEqual(query.call_args.kwargs["IndexName"], "classId-uploadedAt-index")

    def test_unknown_route_returns_not_found(self):
        response = lambda_function.lambda_handler(
            {
                "routeKey": "PATCH /resources",
                "requestContext": {"http": {"method": "PATCH"}},
            },
            None,
        )

        self.assertEqual(response["statusCode"], 404)


if __name__ == "__main__":
    unittest.main()
