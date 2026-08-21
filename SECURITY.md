# Security and data handling

Talent Compass is an offline manager workspace. It does not send employee data to a server.

- The live SQLite database is stored under the current user's operating-system application-data directory.
- Database access is controlled by local file permissions. SQLite does not support usernames or passwords.
- Do not commit a production database, employee photos, exports, or local configuration.
- The database committed under `sample-data/` contains fictional employees only.
- Review organizational privacy, retention, access-control, and employment-data requirements before using real employee information.

To report a security issue, contact the repository owner privately rather than opening a public issue.
