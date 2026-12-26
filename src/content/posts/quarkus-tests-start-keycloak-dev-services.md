---
title: "Quarkus tests that start a Keycloak container you did not ask for"
description: "With quarkus-oidc on the classpath and no server URL, Dev Services starts Keycloak in dev and test mode. Why that hurts CI and how to turn it off."
pubDate: 2027-01-04T08:00:00+05:30
tags: ["quarkus", "testing", "keycloak"]
---

> **How I checked this:** From the Quarkus documentation. Not reproduced, so check the property names against your Quarkus version. The diagrams are simplified pictures of what the documentation describes.

**Short answer:** With `quarkus-oidc` on the classpath and no `quarkus.oidc.auth-server-url`, Quarkus Dev Services starts a Keycloak container in dev and test mode. Turn it off with `quarkus.keycloak.devservices.enabled=false`, or test with `@TestSecurity`.

A Quarkus test run can start a Keycloak container that nobody asked for. There may be no Keycloak anywhere in the test
code and the tests are slow, or fail where Docker is not available. The reason is a feature that is on by default.

This post comes from the Quarkus documentation for Dev Services for Keycloak. I did not reproduce it in a scratch
project, so check the property names against your Quarkus version.

## Words to know first

- **Quarkus:** a Java framework for building services.
- **OIDC (OpenID Connect):** the standard way for an application to let users sign in through an identity server.
- **Keycloak:** a popular identity server that applications use for sign-in.
- **Dev Services:** a Quarkus feature that starts the servers your application needs, such as a database or Keycloak, in a container, by itself, in dev mode and in tests.
- **Container:** a ready-to-run package of a program. Docker or Podman runs it. Without one of them, it cannot start.

![You run the tests. Quarkus sees the quarkus-oidc extension and no auth-server-url. Dev Services then start a Keycloak container, which needs Docker and makes the tests slower.](/images/quarkus-tests-start-keycloak-dev-services/why-keycloak-starts.svg)

*Picture 1: a feature that is on by default.*

## What happens

Dev Services start the containers that your application needs when you run in dev mode or in tests, so that you do not
have to configure them. For OIDC it works like this: if the `quarkus-oidc` extension is on the classpath and you have
not set `quarkus.oidc.auth-server-url`, Quarkus starts a Keycloak container and configures the application to use it.

The consequences in a test run:

- It needs a container runtime. Without Docker or Podman on the CI runner, the startup fails.
- It is slow. Pulling and starting Keycloak adds time to every test run, and to a first run most of all.
- It can hide a missing setting. The application "works" in tests with an OIDC server that is not the one that you
  deploy against.

## Three ways to deal with it

**1. Turn the feature off for tests.** In `application.properties`:

```properties
%test.quarkus.keycloak.devservices.enabled=false
```

**2. Turn OIDC off for the tests that do not need it.** Then no server is needed at all:

```properties
%test.quarkus.oidc.tenant-enabled=false
```

**3. Test your security rules without a real identity provider.** Add `quarkus-test-security` and mark the test with
`@TestSecurity`:

```java
@QuarkusTest
class OrderResourceTest {

    @Test
    @TestSecurity(user = "alice", roles = "admin")
    void adminCanList() {
        given().when().get("/orders").then().statusCode(200);
    }
}
```

The test then checks the role rules of your endpoint and does not depend on any external system. I prefer this one for
unit-level tests. Keep a small number of integration tests against a real identity provider, and run them where
containers are available.

![Switch the Dev Service off for the test profile, or switch OIDC off for the test profile, or fake the signed-in user with TestSecurity so that no identity server is needed.](/images/quarkus-tests-start-keycloak-dev-services/three-fixes.svg)

*Picture 2: three fixes from the Quarkus documentation.*

## When I suspect this

- Tests need Docker, and nothing in the project mentions Docker.
- The first test takes a long time to start and the others are fast.
- The log mentions a Keycloak container or a `quarkus.oidc.auth-server-url` that you never set.

The Quarkus guide for Dev Services for Keycloak lists the property that turns the whole thing off.
