FROM maven:3.9-eclipse-temurin-21

RUN apt-get update && apt-get install -y --no-install-recommends python3 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/eevee
COPY pom.xml .
RUN mvn -B -ntp org.apache.maven.plugins:maven-dependency-plugin:3.8.1:copy-dependencies \
    -DoutputDirectory=/opt/eevee/lib
COPY EeveeCompile.java trigger.py ./
RUN javac EeveeCompile.java && mkdir -p /app/src /app/test
WORKDIR /app
ENTRYPOINT ["python3", "-u", "/opt/eevee/trigger.py"]
