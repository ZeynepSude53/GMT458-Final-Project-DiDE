# Try DiDe with Docker

_Written together with Claude._

You only need [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with Compose). Run this in the project folder:

```bash
docker compose -f docker-compose.demo.yml up --build
```

Open <http://localhost:3002> when the log says `Server running at http://localhost:3000`. That address is the port inside the container; on your computer it is 3002.

| Account | Role | Password |
|---|---|---|
| `demo_user` | user, can report events | `DideDemo.2026` |
| `demo_supervisor` | supervisor, opens the administration panel | `DideDemo.2026` |

The map starts in Ankara with six sample events. Events can only be added inside the Ankara province boundary.

- Stop: `Ctrl+C`
- Delete the containers and all demo data: `docker compose -f docker-compose.demo.yml down -v`
- Port 3002 already in use: in `docker-compose.demo.yml`, change `3002` in both `ports` and `CORS_ORIGIN`.

These passwords are public, so the site is reachable only from your own computer. Do not put this setup on the internet. Routing and e-mail sending are off in the demo.
