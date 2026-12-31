import json
import os
import unittest
from unittest.mock import patch

from botocore.exceptions import ClientError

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
            "description": "  Supplemental class materials  ",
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
        self.assertEqual(
            put_item.call_args.kwargs["Item"]["description"],
            "Supplemental class materials",
        )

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
        self.assertEqual(put_item.call_args.kwargs["Item"]["description"], "")

    def test_upload_accepts_all_configured_categories_and_rejects_old_categories(self):
        categories = (
            "Class Resource",
            "Assignment",
            "Project",
            "Additional Resource",
        )
        for category in categories:
            with self.subTest(category=category):
                body = {
                    "title": "Class materials",
                    "category": category,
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
                    patch.object(lambda_function.table, "put_item"),
                    patch.object(
                        lambda_function.s3,
                        "generate_presigned_post",
                        return_value={"url": "https://s3.example", "fields": {}},
                    ),
                ):
                    response = lambda_function.lambda_handler(event, None)

                self.assertEqual(response["statusCode"], 201)

        body["category"] = "PPT"
        event["body"] = json.dumps(body)
        response = lambda_function.lambda_handler(event, None)
        self.assertEqual(response["statusCode"], 400)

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

    def test_complete_upload_marks_the_resource_ready_after_s3_check(self):
        item = {
            "resourceId": "resource-1",
            "classId": "default",
            "status": "PENDING",
            "s3Key": "resources/default/resource-1",
            "filename": "lesson.pdf",
            "title": "Lesson",
            "category": "Assignment",
            "uploadedAt": "2026-12-28T10:00:00Z",
            "classDate": "2026-12-27",
            "contentType": "application/pdf",
        }
        event = {
            "routeKey": "POST /resources/{resourceId}/complete",
            "pathParameters": {"resourceId": "resource-1"},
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
        }

        with (
            patch.object(lambda_function.table, "get_item", return_value={"Item": item}),
            patch.object(
                lambda_function.s3,
                "head_object",
                return_value={"ContentLength": 1234, "ContentType": "application/pdf"},
            ),
            patch.object(lambda_function.table, "update_item") as update_item,
        ):
            response = lambda_function.lambda_handler(event, None)

        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(json.loads(response["body"])["key"], "resource-1")
        update_item.assert_called_once()

    def test_complete_upload_returns_actionable_error_for_s3_permission_failure(self):
        item = {
            "resourceId": "resource-1",
            "classId": "default",
            "status": "PENDING",
            "s3Key": "resources/default/resource-1",
            "filename": "lesson.pdf",
            "title": "Lesson",
            "category": "Assignment",
            "uploadedAt": "2026-12-28T10:00:00Z",
            "classDate": "2026-12-27",
            "contentType": "application/pdf",
        }
        event = {
            "routeKey": "POST /resources/{resourceId}/complete",
            "pathParameters": {"resourceId": "resource-1"},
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
        }
        access_denied = ClientError(
            {"Error": {"Code": "AccessDenied", "Message": "Denied"}},
            "HeadObject",
        )

        with (
            patch.object(lambda_function.table, "get_item", return_value={"Item": item}),
            patch.object(lambda_function.s3, "head_object", side_effect=access_denied),
        ):
            response = lambda_function.lambda_handler(event, None)

        self.assertEqual(response["statusCode"], 502)
        self.assertIn("S3", json.loads(response["body"])["message"])

    def test_authenticated_list_returns_only_ready_resources_from_class_index(self):
        ready_item = {
            "resourceId": "resource-1",
            "filename": "lesson.pdf",
            "title": "Lesson",
            "description": "Read before class",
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
                    "requestContext": {
                        "http": {"method": "GET"},
                        "authorizer": {
                            "jwt": {
                                "claims": {
                                    "sub": "student-sub",
                                    "cognito:groups": '["Students"]',
                                }
                            }
                        },
                    },
                    "headers": {
                        "origin": "https://class-resources-dashboard-angular.amplify.app"
                    },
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
                    "description": "Read before class",
                    "category": "Assignment",
                    "uploaded_date": "2026-12-28",
                    "class_date": "2026-12-27",
                }
            ],
        )
        self.assertEqual(query.call_args.kwargs["IndexName"], "classId-uploadedAt-index")
        self.assertEqual(
            response["headers"]["access-control-allow-origin"],
            "https://class-resources-dashboard-angular.amplify.app",
        )

    def test_cors_does_not_allow_unlisted_origins(self):
        with patch.object(lambda_function.table, "query", return_value={"Items": []}):
            response = lambda_function.lambda_handler(
                {
                    "routeKey": "GET /resources",
                    "requestContext": {
                        "http": {"method": "GET"},
                        "authorizer": {
                            "jwt": {
                                "claims": {
                                    "sub": "teacher-sub",
                                    "cognito:groups": '["Teachers"]',
                                }
                            }
                        },
                    },
                    "headers": {"origin": "https://unlisted.example"},
                },
                None,
            )

        self.assertEqual(response["statusCode"], 200)
        self.assertNotIn("access-control-allow-origin", response["headers"])

    def test_resource_list_requires_student_or_teacher_group(self):
        response = lambda_function.lambda_handler(
            {
                "routeKey": "GET /resources",
                "requestContext": {"http": {"method": "GET"}},
            },
            None,
        )

        self.assertEqual(response["statusCode"], 403)
        self.assertIn("Student or teacher", json.loads(response["body"])["message"])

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
