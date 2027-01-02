# Class Resources Dashboard

The frontend is an Angular application with student and teacher dashboards.

## Run locally

Install dependencies and start the Angular development server:

```powershell
npm ci
npm start
```

Open `http://localhost:4200/` to choose Student or Teacher login.

## Build

```powershell
npm run build
```

## Deploy with AWS Amplify

Connect the repository and deploy the desired branch in AWS Amplify. Amplify
uses `amplify.jsonc` to install dependencies, build the Angular app, publish
`dist/class-resources-dashboard/browser`, and route client-side URLs such as
`/teacher` to the Angular app.

The resources API base URL is configured in `src/app/resource-api.service.ts`
and points to the deployed API Gateway. Signed-in Students and Teachers can
view resources and download files.

## Role-based sign-in and uploads

Student and Teacher dashboards sign in with Cognito using OAuth authorization
code grant with PKCE. The app client must be a public client with no client
secret, authorization code grant enabled, and the `openid` scope allowed.

In the Cognito user pool app client, add these callback URLs:

- `http://localhost:4200/student`
- `http://localhost:4200/teacher`
- `https://class-resources-dashboard-angular.amplify.app/student`
- `https://class-resources-dashboard-angular.amplify.app/teacher`

Add these sign-out URLs:

- `http://localhost:4200/`
- `http://localhost:4200/student`
- `https://class-resources-dashboard-angular.amplify.app/`
- `https://class-resources-dashboard-angular.amplify.app/student`

Add student accounts to the Cognito `Students` group and teacher accounts to
the `Teachers` group. The login choice only accepts accounts in its matching
group.

Users can reset a forgotten password from the login page. Cognito must have a
verified email or phone number configured as an account-recovery destination
for each account.

The dashboard creates a ZIP in the browser when multiple files are selected.
A single selected file is uploaded without being zipped. Supported types are
CSV, PDF, PowerPoint, notebooks, and ZIP, up to 25 MiB. The teacher selects
the class date in the date picker; it is stored separately from upload date.
Teachers may add an optional description of up to 500 characters to each
resource; descriptions appear in both dashboards.

Configure API Gateway CORS to allow the two app origins above, methods `GET`,
`POST`, and `DELETE`, and headers `authorization` and `content-type`. Configure
the S3 bucket CORS to allow those origins, method `POST`, and header `*`; the
bucket must remain private. Protect `GET /resources` and
`GET /resources/{resourceId}/download-url` with the Cognito JWT authorizer.
Lambda's `TEACHERS_GROUP` must be exactly `Teachers` and `STUDENTS_GROUP`
must be exactly `Students`.

The Lambda upload endpoint creates short-lived S3 form fields, the browser
posts the file directly to S3, then calls the Lambda completion endpoint. The
S3 bucket CORS configuration is required for browser uploads.
