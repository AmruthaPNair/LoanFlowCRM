# LoanFlow CRM

A responsive loan sales and call-centre CRM for lead management and assignment, call tracking, follow-ups, document verification, loan applications, employee performance, and reporting.

## Technology

- React 18, Vite, React Router, Lucide React, Recharts
- Node.js, Express.js, MongoDB, Mongoose
- JWT authentication and bcrypt password hashing
- Multer for validated document and CSV uploads

## Quick start

### Backend

```powershell
cd backend
npm install
Copy-Item .env.example .env
npm start
```

By default, the API runs at `http://localhost:5000`. With an empty `MONGO_URI`, development uses an in-memory MongoDB instance and seeds demo records at startup. This data is discarded when the backend process stops.

For persistent local or production storage, configure `MONGO_URI` to point to a MongoDB database before starting the backend. To populate an empty persistent database with demo records, run `npm run seed` from `backend`.

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173` and proxies `/api` requests to `http://localhost:5000`. Set `VITE_API_PROXY_TARGET` if the backend is listening on another address.

### Checks

```powershell
# From backend
npm test

# From frontend
npm run build
```

## Demo credentials

- Admin: `admin@loanflow.local` / `Admin@12345`
- Staff: `staff1@loanflow.local` / `Staff@12345`

Change demo credentials and use a strong unique `JWT_SECRET` before deploying.

## URLs

- Admin: `http://localhost:5173/admin`
- Staff: `http://localhost:5173/staff`
- Mobile Admin: `http://localhost:5173/mobile-admin`
- Login: `http://localhost:5173/login`
- API health: `http://localhost:5000/api/health`

The Mobile Admin URL provides a compact interface for the Admin dashboard and operational modules; it uses the same API and role permissions as the desktop Admin interface.

## Environment variables

| Variable | Purpose |
|---|---|
| `PORT` | Backend listening port |
| `MONGO_URI` | MongoDB connection string; empty uses ephemeral in-memory MongoDB for development |
| `JWT_SECRET` | Secret used to sign access tokens; set a long random value |
| `JWT_EXPIRES_IN` | Access-token lifetime |
| `CLIENT_URL` | Allowed frontend origin |
| `APP_TIMEZONE` | Timezone used for date-based dashboard and report calculations |
| `VITE_API_PROXY_TARGET` | Optional frontend development proxy target |

## Implemented workflows

- Admin dashboard statistics and employee performance are calculated from persisted CRM records.
- Admin lead CRUD, search/filter, duplicate detection, CSV import/export, assignment, reassignment, assignment history, and workload reporting.
- Employee management, deactivation, profile/performance details, password reset, and target configuration.
- Call logging with outcome/remarks, idempotency support, and record-based target progress.
- Follow-up creation, editing, completion/cancellation, and overdue/today/upcoming views.
- Private document upload, file validation, Admin verification/rejection, and permission-checked file access.
- Bank and loan-scheme management, application status/timeline workflows, approval, rejection, disbursement, and closure.
- Date-filtered Admin reports, CSV export, and persistent workspace settings.
- Staff dashboard, assigned-lead view, and scoped access to relevant calls, follow-ups, documents, and applications.
- Staff profile name and phone updates.

Staff authorization is enforced by backend routes; the frontend's role-based navigation is not the security boundary.

## Main API endpoints

All endpoints are prefixed with `/api`. Routes marked Admin require an Admin role; other routes require authentication and apply Staff record scoping where applicable.

| Area | Endpoints |
|---|---|
| Authentication | `POST /auth/login`, `POST /auth/register` (Admin), `GET /auth/me`, `PUT /auth/me`, `POST /auth/change-password` |
| Employees | `GET /employees`, `POST /employees`, `GET /employees/:id`, `PUT /employees/:id`, `DELETE /employees/:id`, `POST /employees/:id/reset-password` (Admin) |
| Leads | `GET /leads`, `POST /leads`, `GET /leads/:id`, `PUT /leads/:id`, `DELETE /leads/:id`, `POST /leads/assign`, `GET /leads/assignments/workload`, `GET /leads/assignments/history`, `POST /leads/bulk-upload`, `GET /leads/export.csv` |
| Calls and follow-ups | `GET/POST /calls`, `GET /followups`, `POST /followups`, `PUT /followups/:id` |
| Documents | `GET /documents`, `POST /documents/upload`, `PUT /documents/:id/verify` (Admin), `GET /documents/:id/file` |
| Applications | `GET /applications`, `GET /applications/:id`, `POST /applications`, `PUT /applications/:id` |
| Banks and schemes | `GET/POST /banks`, `PUT/DELETE /banks/:id`, `GET/POST /schemes`, `PUT/DELETE /schemes/:id` (write actions Admin) |
| Dashboards | `GET /dashboard/admin` (Admin), `GET /dashboard/staff` |
| Reports | `GET /reports/performance`, `/reports/calls`, `/reports/leads`, `/reports/conversion`, `/reports/applications`, `/reports/disbursements`, `/reports/followups` (Admin) |
| Settings | `GET/PUT /settings` (Admin) |

Uploaded customer documents are limited to PDF, JPG, and PNG files up to 5 MB. Configure production storage, backups, secrets, and HTTPS for deployment; the included in-memory MongoDB mode is development-only and does not provide durable persistence.
