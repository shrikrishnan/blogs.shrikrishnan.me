---
title: "SonarQube in GitHub Actions: a checklist and two errors"
description: "What a Maven project needs for a SonarQube scan in GitHub Actions, and the error messages I got from an unreachable host and a missing host."
pubDate: 2027-01-05T08:00:00+05:30
tags: ["sonarqube", "github-actions", "maven"]
---

> **How I checked this:** Partly tested. The two errors are from real runs of the Maven scanner plugin 5.9.0.7382. The checklist comes from the SonarSource documentation, and I did not run a full scan against a real server. The diagrams are simplified pictures of what I tested and read.

**Short answer:** A SonarQube scan in GitHub Actions needs `SONAR_TOKEN`, `SONAR_HOST_URL`, `fetch-depth: 0` and a coverage report. In my runs, `Failed to query server version` meant that the server could not be reached, and `You must define the following mandatory properties: sonar.organization` appeared when no host was configured.

Adding a SonarQube scan to a pipeline is a small change with a long list of things that can go wrong, and the errors do
not always say which one. This is the checklist that I use, and two failures that I reproduced.

I ran the Maven scanner plugin (`sonar-maven-plugin` 5.9.0.7382) on a tiny project. I did not run a full scan against a
real server in this post, so the checklist comes from the SonarSource documentation and from my own pipelines.

## Words to know first

- **SonarQube:** a server that checks code quality and security and keeps the history of the results.
- **Scanner:** the tool that reads your code and sends the result to the server. For Maven projects it is a Maven plugin.
- **Token:** a password-like string that lets the scanner log in. Keep it in a secret, never in the code.
- **Code coverage:** the share of your code that your tests run. JaCoCo measures it and writes a report that Sonar reads.

![Check out the code with full history, build and test so that JaCoCo writes the coverage report, run the Sonar Maven scanner, and send the result to the SonarQube server, which needs the token and the URL.](/images/sonarqube-github-actions-maven-checklist/scan-pipeline.svg)

*Picture 1: the order matters, the scan comes after the tests.*

## The checklist

1. **Token as a secret.** `SONAR_TOKEN` belongs in repository or organization secrets. The scanner reads it from the
   environment, so it never appears on the command line.
2. **Server URL as a variable.** `SONAR_HOST_URL` is not secret, so a repository or organization variable is enough.
3. **Full history.** Use `fetch-depth: 0` in `actions/checkout`. The default shallow clone is too short for the
   analysis to find the new code and the blame information.
4. **Coverage.** JaCoCo has to run before the scan, so the scan must come after `verify` or `test`. The XML report is
   expected at `target/site/jacoco/jacoco.xml`, and the property `sonar.coverage.jacoco.xmlReportPaths` changes that.
5. **Project key.** Set `sonar.projectKey` once, in the POM or on the command line, and keep it identical to the project
   that exists on the server.
6. **Right scanner.** For a Maven build, use the Maven plugin goal. The generic scan action is meant for builds that
   have no Maven or Gradle integration.

A job that follows the list:

```yaml
- uses: actions/checkout@v7
  with:
    fetch-depth: 0
- uses: actions/setup-java@v5
  with:
    distribution: temurin
    java-version: "21"
    cache: maven
- name: Build, test and scan
  run: mvn -B verify org.sonarsource.scanner.maven:sonar-maven-plugin:sonar
  env:
    SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}
    SONAR_HOST_URL: ${{ vars.SONAR_HOST_URL }}
```

## Error 1: the server cannot be reached

I pointed the scanner at a port where nothing listens:

```text
[ERROR] Failed to query server version: Call to URL [http://127.0.0.1:9/api/v2/analysis/version] failed: null
[ERROR] Failed to execute goal org.sonarsource.scanner.maven:sonar-maven-plugin:5.9.0.7382:sonar
  (default-cli) on project ...: The scanner bootstrapping has failed! See the logs for more details.
```

The words "bootstrapping has failed" sound like an installation problem. The line above them is the real message: the
very first call to the server failed. Check the URL, the network path from the runner, and the TLS trust of the runner
before you look at anything else.

## Error 2: no host configured at all

With no host and no token:

```text
[ERROR] You must define the following mandatory properties: sonar.organization
```

The scanner asked for an organization, which a self-hosted server does not have. My reading, which I did not check in
the documentation, is that without a host the scanner falls back to the SonarQube Cloud default, and that service
needs an organization. In a pipeline, this message may mean that `SONAR_HOST_URL` is empty. A variable that is set at
the wrong level, for example in an environment that the job does not use, can produce exactly this.

![Error 1: the scanner calls a URL where nothing listens and reports Failed to query server version, then says the bootstrapping has failed. Error 2: no host is set and the scanner asks for the mandatory property sonar.organization.](/images/sonarqube-github-actions-maven-checklist/two-errors.svg)

*Picture 2: the first error line tells you more than the Maven summary.*

## Takeaways

- Print `echo "host set: ${SONAR_HOST_URL:+yes}"` in a debug step if you are unsure. It shows whether the variable has
  a value, and nothing else.
- Read the first `[ERROR]` line of the scanner, not the Maven summary at the bottom.
