---
title: "Removing quarkus-scheduler broke code that never imported it"
description: "cron-utils reached my code through quarkus-scheduler. Removing the extension broke the compile. How to see it with dependency:tree and fix it."
pubDate: 2027-01-02T08:00:00+05:30
tags: ["quarkus", "maven", "java"]
---

> **How I checked this:** Tested with Maven and the Quarkus 4.0.2 BOM in a small project. I did not run `dependency:analyze`. The diagrams are simplified pictures of what I measured.

**Short answer:** The `cron-utils` library came into the project through `quarkus-scheduler`. After the extension was removed, the compile failed with `package com.cronutils.model does not exist`. Declare `com.cronutils:cron-utils` directly if your code imports it.

I removed `quarkus-scheduler` from a service because it no longer needed scheduled jobs. The build then failed in code
that had nothing to do with scheduling: it used a cron expression class. The class came from `cron-utils`, a library
that I never declared. It was there only because the scheduler extension pulled it in.

This is a transitive dependency problem, and Maven can show it in one command. I rebuilt it in a small project.

## Words to know first

- **Dependency:** a library that your project needs. You list it in `pom.xml`.
- **Transitive dependency:** a library that you did not list, which comes along because another dependency needs it.
- **BOM (bill of materials):** a list of tested library versions. Quarkus publishes one, so you can leave the version out.
- **Compile error:** Java refuses to build because it cannot find a class that your code imports.

![Your project lists quarkus-scheduler. That extension and its sub-modules depend on cron-utils 9.2.1, so cron-utils is on your classpath even though you never listed it.](/images/removing-quarkus-scheduler-cron-utils-transitive/where-cron-utils-came-from.svg)

*Picture 1: the chain that dependency:tree showed.*

## Reproduce it

The project imports the Quarkus 4.0.2 BOM and has one class that uses `com.cronutils.model.CronType`. I made three
variants.

**1. With `quarkus-scheduler`.** The tree, filtered to the library:

```text
$ mvn dependency:tree -Dincludes=com.cronutils
[INFO] \- io.quarkus:quarkus-scheduler:jar:4.0.2:compile
[INFO]    \- io.quarkus:quarkus-scheduler-kotlin:jar:4.0.2:compile
[INFO]       \- io.quarkus:quarkus-scheduler-common:jar:4.0.2:compile
[INFO]          \- com.cronutils:cron-utils:jar:9.2.1:compile
```

The class compiles, even though my `pom.xml` never mentions `cron-utils`.

**2. Without it.** The same code, with the dependency removed:

```text
[ERROR] .../App.java:[1,40] package com.cronutils.model does not exist
[ERROR] .../App.java:[1,127] cannot find symbol
  symbol:   variable CronType
  location: class lab.App
```

**3. With `cron-utils` declared.** I added it, with no version, because the Quarkus BOM manages it:

```xml
<dependency>
  <groupId>com.cronutils</groupId>
  <artifactId>cron-utils</artifactId>
</dependency>
```

The compile passed, and the tree shows `com.cronutils:cron-utils:jar:9.2.1:compile` as a direct dependency.

![With quarkus-scheduler the code that imports the cron-utils class CronType compiles. After the extension is removed the same code fails with: package com.cronutils.model does not exist.](/images/removing-quarkus-scheduler-cron-utils-transitive/before-and-after-removing.svg)

*Picture 2: the code did not change, the classpath did.*

## The rule I take from it

If my code imports a class, the library that has it belongs in my `pom.xml`, even when something else already brings it.
Otherwise the day that "something else" goes away, the build breaks in a place that looks unrelated.

## Finding these before removing something

- Before removing a dependency, run `mvn dependency:tree -Dincludes=<groupId>` for the libraries that your code uses.
- Maven's `dependency:analyze` goal reports "used undeclared dependencies", which is this exact situation. I did not
  run it for this post, but it is the tool built for it.
- Compile after the change, locally, before you push. The error is cheap to read and slow to find in CI logs.
