# DiDe: Loading only the events in the visible map area

**GMT 458 Web GIS, Final Assignment** · Zeynep Sude · Hacettepe University · January 2027

DiDe (Digital Detectives of Environment) is a participatory Web GIS application for reporting events on a map (Node.js/Express, PostgreSQL/PostGIS, Leaflet). This work extends a fork of [banbar/GMT458-Final-Project-DiDE](https://github.com/banbar/GMT458-Final-Project-DiDE).

| | |
|---|---|
| **Live site** | https://dide-gmt458-v7bt.onrender.com (sleeps after 15 idle minutes; the first visit then takes about 1 minute) |
| **Try it with Docker** | `docker compose -f docker-compose.demo.yml up --build`, then http://localhost:3002 |
| **Main result** | Mean response time fell from 719 ms to 154 ms, response size from 266 KB to 53 KB |
| **DiDe setup guide** | [docs/DiDe_original_README.md](docs/DiDe_original_README.md) (the original README) |

The code and technical descriptions were written together with Claude. The problem definition, design decisions and interpretation of the results are Zeynep Sude's.

## Contents

1. [Contribution: loading events by visible area](#1-contribution-loading-events-by-visible-area)
2. [Performance measurement with JMeter](#2-performance-measurement-with-jmeter)
3. [Docker image](#3-docker-image)
4. [Deployment and HTTPS](#4-deployment-and-https)
5. [CI/CD with GitHub Actions](#5-cicd-with-github-actions)
6. [AI usage](#6-ai-usage)
7. [Pull request](#7-pull-request)
8. [References](#8-references)

---

## 1. Contribution: loading events by visible area

### 1.1 Problem

The current problem is that the `/api/events_all` endpoint returns all active events, regardless of the location the user is viewing on the map. For example, while the user is examining Ankara, the data of events in Istanbul, Izmir and other cities is also sent unnecessarily from the server to the client.

This can lead to:

- unnecessary data transfer,
- increased server load,
- slower loading of the map,
- unnecessary resource use on the client side,
- scalability problems as the amount of data grows.

### 1.2 Related literature

Yang et al. (2005) [1] state that the performance of a web-based GIS can become an issue when it distributes large volumes of data or serves massive user interactions. DiDe carried a similar risk: `/api/events_all` returned all 10,000 test events even when the user was viewing only Ankara. The authors also list client-side dynamic data requests among the techniques that improve data transmission. Requesting events as the map view changes follows the same general idea.

Giuliani et al. (2013) [2] emphasize that the performance of geospatial services must be measured and monitored to track latencies, bottlenecks and errors, and they used Apache JMeter in their tests. For this reason, the effect of the change in this project was measured with JMeter before and after, through response time, requests per second and failed requests ([Section 2](#2-performance-measurement-with-jmeter)).

### 1.3 Design decisions

| Decision | Reason |
|---|---|
| The bbox parameter is optional | If the bbox were mandatory, the supervisor could see only the events inside the specified geographic area and could not follow events in other regions. This would break the functionality of the existing events table. |
| The request is sent when the map movement ends | If requests were sent continuously while the map moves, unnecessary network traffic would occur, the server and database load would increase, and the map could become less responsive to use. |
| The visible area is requested with a 25% margin on each side | It prevents repeated API requests during small map movements. Slightly more data is fetched, but requests are less frequent. Because the queried area grows to about 2.25 times its size, 25% is a starting value. |

Measures of success: lower response time and response size, and more requests per second.

### 1.4 How it works

1. When the map stops moving, Leaflet fires its `moveend` event. If the view is still inside the area already loaded, no new request is sent ([public/app.js](public/app.js)).
2. If the view has left that area, the client sends the four edges: `/api/events_all?bbox=west,south,east,north` (WGS84, degrees).
3. The server validates the values and returns `400` if they are invalid. If they are valid, it adds this condition to the query ([index.js](index.js)):

```sql
AND o.geom && ST_MakeEnvelope($4, $5, $6, $7, 4326)
```

`ST_MakeEnvelope` builds a rectangle from the four numbers. `&&` checks whether two bounding boxes intersect and can use the GiST spatial index on `event.geom`. Without a bbox, the response contains all events, as before.

**The index is not always used.** Output of `EXPLAIN (ANALYZE, BUFFERS)` with 10,000 events:

| Queried area | Scan type | Rows returned | Pages read | Time |
|---|---|---|---|---|
| Ankara with 25% margin | Sequential Scan | 2,036 | 534 | 2.362 ms |
| Small area (0.05° × 0.05°) | Bitmap Index Scan (GiST) | 47 | 42 | 0.626 ms |

PostgreSQL's query planner may have estimated that accessing 20% of the data through the index would cost more than scanning the whole table sequentially (Sequential Scan). This does not mean that the index does not work. When fewer events are queried with a smaller bbox, the index is more likely to be preferred.

### 1.5 Limitations

- Bbox filtering is less useful when the user views the map at a very wide scale and the queried area covers a large part of the events, because the amount of data processed and sent does not decrease significantly.
- A logged-in expert still downloads all events at login, because of the events table.

### 1.6 Separate bug fix: clustering

Separately from the main contribution, a bug that stopped the points on the map from clustering was fixed. The page loaded the MarkerCluster plugin without a version number and received version 2.0.0, which does not work on this page. The plugin is now pinned to the working version 1.5.3 ([public/index.html](public/index.html)).

---

## 2. Performance measurement with JMeter

### 2.1 Method

- **Data:** 10,000 test events spread across Türkiye, 2,000 of them in Ankara ([JMeter/01_test_olaylari_ekle.sql](JMeter/01_test_olaylari_ekle.sql))
- **Load:** 10 concurrent users, 5-second ramp-up, gzip requested as browsers do ([JMeter/events_all.jmx](JMeter/events_all.jmx))
- **Comparison:** "Before" has no bbox (750 requests), "after" uses the Ankara bbox with a 25% margin (6,000 requests). Each was repeated for three valid runs ([JMeter/4-olcum-tekrarli.bat](JMeter/4-olcum-tekrarli.bat)).
- **Environment:** JMeter 5.6.3, Intel i5-12450H, 15.7 GB RAM. JMeter, the application and the database ran on the same computer.

### 2.2 Results

Values are the median of three runs, with the minimum and maximum in parentheses.

| Measure | Before (no bbox) | After (bbox, 25% margin) | Change |
|---|---|---|---|
| Events returned | 10,000 | 2,036 | 4.9 times fewer |
| Mean response time | 719 ms (708 – 1154) | 154 ms (152 – 248) | 4.7 times shorter |
| P95 response time | 896 ms (887 – 1365) | 195 ms (191 – 347) | 4.6 times shorter |
| Requests per second | 12.77 (8.16 – 12.94) | 62.01 (39.18 – 62.65) | 4.9 times more |
| Response size (gzip) | 266 KB | 53 KB | 5.0 times smaller |
| Failed requests | 0 | 0 | |

**Before:**

![JMeter Statistics table without bbox: 750 requests, mean 719 ms, 12.77 requests/s](images/ss/jmeter-uzun-once-statistics.png)

**After:**

![JMeter Statistics table with bbox: 6000 requests, mean 154 ms, 62.01 requests/s](images/ss/jmeter-uzun-sonra-statistics.png)

The `isinma` row holds the warm-up requests, which are not part of the results.

### 2.3 Interpretation

After the optimization, the mean response time fell from 719 ms to 154 ms, while the number of requests handled per second rose from 12.8 to 62. The drop in the P95 value from 896 ms to 195 ms shows that slow requests also improved considerably and that the system responds faster under heavy load. The P95 response time decreased by about 78%.

The decrease in the number of events and the improvement in response time are close to each other. This suggests that a significant part of the performance gain comes from the reduced amount of data processed and sent.

The test was run on a single computer and Node.js was the heavy user of the processor. This suggests that the bottleneck is most likely in the Node.js layer. In particular, processing the data and converting it to JSON may have increased the processor load. However, no definite conclusion can be reached without a detailed profiling analysis.

### 2.4 Limitations of the measurement

- Everything ran on one computer, so internet latency is not included in the results.
- During one "before" run the computer went to sleep and 10 requests failed. That run was discarded and replaced with a new one.
- The two runs taken after the sleep were about 1.6 times slower; the cause was not confirmed. Even so, the before/after ratio stayed at about 4.7 in all three pairs.

---

## 3. Docker image

Only [Docker Desktop](https://www.docker.com/products/docker-desktop/) is needed. One command starts the application, the PostGIS database and the sample data:

```bash
git clone -b 2220674026-bbox-performance https://github.com/ZeynepSude53/GMT458-Final-Project-DiDE.git
cd GMT458-Final-Project-DiDE
docker compose -f docker-compose.demo.yml up --build
```

Address: http://localhost:3002 (the first start took 84 seconds on the computer where it was tested)

| Account | Role | Password |
|---|---|---|
| `demo_user` | Can add events | `DideDemo.2026` |
| `demo_supervisor` | Opens the administration panel | `DideDemo.2026` |

These passwords are public, so the site can only be opened from the computer it runs on.

![DiDe running with Docker: six sample events shown as one cluster in Ankara](images/ss/docker-demo-harita.png)

- The [Dockerfile](Dockerfile) packages only the application (Node.js 24, 378 MB). PostGIS runs in a separate container.
- The application runs as a non-root user, and its health is monitored through `/health`.
- The image contains no passwords and no `.env` file. The database password and keys are generated randomly at first start.
- Routing and e-mail sending are off in this demo.

How to stop it, delete the data or change the port: [docker/README.md](docker/README.md)

---

## 4. Deployment and HTTPS

**Site:** https://dide-gmt458-v7bt.onrender.com

| Part | Where it runs |
|---|---|
| Application | Render, free plan, Frankfurt ([render.yaml](render.yaml)) |
| PostGIS database | Neon, free plan, Frankfurt |
| SSL certificate | Issued and renewed automatically by Render; `http://` requests are redirected to `https://` |

The database is on Neon because Render's own free database expires after 30 days. Setup steps: [render/README.md](render/README.md) (in Turkish)

![Live site open over HTTPS, logged in as test_user](images/ss/https-canli-site.png)

### 4.1 Why is HTTPS needed?

If the site were served over HTTP, the browser would block access to my location, so I could not add an event using my current position. For this reason, HTTPS is necessary for DiDe's geospatial data collection function.

### 4.2 Field trial and location accuracy

On the live site, location permission was granted and a test event of type "Yol hasarı" (road damage) was added at the current position. The blue circle shows the accuracy reported by the browser.

![Live location obtained over HTTPS, with its accuracy circle](images/ss/https-canli-konum.png)

![Test event saved with the location, event ID 1](images/ss/https-canli-olay.png)

Phones are more suitable for field work because they usually provide a more precise location thanks to GPS. Location accuracy greatly affects the quality of the collected data. In my trial with a laptop, the accuracy circle covered both the park and 1. TBMM Street, so the exact place of the damage could not be understood from the location alone. If the place of an event that needs intervention, such as damage or environmental pollution, is shown correctly, the problem can be resolved more easily.

### 4.3 Limits of the free server

The most challenging limit of the free server is that it goes into sleep mode while it is not used (cold start). A user who wants to collect data in the field may have to wait for the server to become active again. This delay can negatively affect the data collection process, especially when reporting urgent events and in areas with a weak internet connection.

Other limits: new users cannot complete sign-up on the site (verification e-mail is not set up), routing is off, and the database is limited to 1 GB.

---

## 5. CI/CD with GitHub Actions

```mermaid
flowchart LR
    A[git push] --> B[API tests]
    A --> C[Docker image]
    B --> D{Did both pass?}
    C --> D
    D -- Yes --> E[Render deploys the new version]
    D -- No --> F[Site stays on the old version]
```

**Continuous integration (CI).** Two jobs run side by side on every push ([.github/workflows/ci.yml](.github/workflows/ci.yml)):

- **API tests** (job "API testleri"): The application starts with a real PostGIS database and 11 tests run. They cover the bbox filter, invalid bbox values, login, adding events, the Ankara boundary and the photo backup ([test/api.test.js](test/api.test.js)).
- **Docker image** (job "Docker imajı"): The image is built from scratch, then the home page and a bbox query are checked.

**Continuous deployment (CD).** With `autoDeployTrigger: checksPass` in `render.yaml`, Render deploys a version pushed to the deployment branch only if both jobs succeed. No server password has to be stored on GitHub.

| Trial (29 December 2026, Türkiye time) | Tests | Deployment |
|---|---|---|
| [Normal push](https://github.com/ZeynepSude53/GMT458-Final-Project-DiDE/actions/runs/52527518802) | ✅ finished at 16:10:12 | Started at 16:10:16, completed at 16:11:03 |
| [One test broken on purpose](https://github.com/ZeynepSude53/GMT458-Final-Project-DiDE/actions/runs/52528329057) | ❌ API tests failed | Did not start; the site stayed on the old version |

![First successful GitHub Actions run](images/ss/github-actions-ci.png)

![Test broken on purpose: API tests failed and nothing was deployed](images/ss/github-actions-basarisiz-test.png)

If a faulty bbox query reached the live site, a user in the field could see the events in their area incompletely or incorrectly, or might not see them at all. This could negatively affect the monitoring of events and decision-making in the field. Automated tests make it possible to detect such errors before they reach the live environment.

---

## 6. AI usage

At the start of the project, I gave Claude the assignment guidelines and `PROJE_DURUMU.md`, a file describing my lab work. In my first prompt, I stated that I wanted to do the project step by step and by learning:

> *"Explain the logic of the code or SQL you write, even if not line by line. Let's not move on to the next step before I understand. [...] If something does not work, let's first find the cause of the error together. Do not guess the error; diagnose it by looking at logs and outputs."* (translated from Turkish)

**How I used it.** I used Claude for the bbox code, the JMeter test plan, the Docker files, the automated tests and the server setup. Claude also found candidate papers, and I checked that they are in Scopus. Claude prepared the outline of this report, its translation and the draft of the literature paragraphs.

I chose the performance topic and made the design decisions:

> *"BBox must definitely be optional. The request should be sent when the map movement ends."* (translated from Turkish)

I researched and answered the questions Claude asked me, and I interpreted the measurement results myself.

**Errors and how they were fixed.** Claude's answers were not always correct. It explained the 14-fold speed-up in a short test by waiting time. In a longer measurement, the gain turned out to be about 4.7 times, and we abandoned that explanation.

Another error was that the points on the map did not cluster. Together with Claude, I found that the cause was an incompatibility in the new 2.0.0 version of the MarkerCluster plugin. To solve it, I decided to pin the plugin to version 1.5.3, which is compatible with the existing system.

**What I learned.** Through this assignment, I better understood how a Web GIS application works in the background and how its performance can be improved. I learned spatial filtering with a bbox, how GiST indexes work, and how reducing unnecessary data transfer affects system performance. I gained experience in running performance tests with JMeter and in comparing and interpreting the results. I also realized that when developing a feature, it is not enough that it works: it must not break existing functions, and its effect on the user experience must be considered. I gained hands-on experience with GitHub, Docker, CI/CD and deployment to a server.

I used AI not only to have code written, but also to understand the causes of the errors I encountered, to evaluate different solutions and to learn the logic of the improvements I made. Overall, this assignment helped me combine my geomatics engineering knowledge with software development processes and better understand the path of a project from development to live deployment.

---

## 7. Pull request

The contribution is ready on the branch [`2220674026-bbox-performance`](https://github.com/ZeynepSude53/GMT458-Final-Project-DiDE/tree/2220674026-bbox-performance). Each part is a separate commit, so the bbox change can be integrated on its own. A pull request to the [original repository](https://github.com/banbar/GMT458-Final-Project-DiDE) will follow if the instructor invites one.

---

## 8. References

1. Yang, C., Wong, D. W., Yang, R., Kafatos, M., & Li, Q. (2005). Performance-improving techniques in web-based GIS. *International Journal of Geographical Information Science, 19*(3), 319–342. https://doi.org/10.1080/13658810412331280202
2. Giuliani, G., Dubois, A., & Lacroix, P. (2013). Testing OGC Web Feature and Coverage Service performance: Towards efficient delivery of geospatial data. *Journal of Spatial Information Science, 7*, 1–23. https://doi.org/10.5311/JOSIS.2013.7.112

## License

[GNU General Public License v3.0](LICENSE), as in the original project.
