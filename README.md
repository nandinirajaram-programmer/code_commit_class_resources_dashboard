# Class Resources Dashboard

The frontend is an Angular application with student and teacher dashboards.

## Run locally

Install dependencies and start the Angular development server:

```powershell
npm ci
npm start
```

Open `http://localhost:4200/` for the student dashboard or
`http://localhost:4200/teacher` for the teacher dashboard.

## Build

```powershell
npm run build
```

## Deploy with AWS Amplify

Connect the repository and deploy the desired branch in AWS Amplify. Amplify
uses `amplify.jsonc` to install dependencies, build the Angular app, publish
`dist/class-resources-dashboard/browser`, and route client-side URLs such as
`/teacher` to the Angular app.

The resources API base URL is currently `http://127.0.0.1:8000`, configured in
`src/app/resource-api.service.ts`. Update it to the deployed API URL when a
backend is available. The current repository does not include a backend or a
download endpoint, so student downloads are disabled until that API is added.
