TRICK_HOME := $(abspath $(dir $(lastword $(MAKEFILE_LIST)))../..)
JAVA_BUILD_DIR = ${TRICK_HOME}/libexec/trick/java/build


include ${TRICK_HOME}/share/trick/makefiles/Makefile.common

# Retry temporary download failures from Maven Central within a single Maven run.
# Each Maven version ignores the properties it does not know, so both sets
# are passed unconditionally:
#   maven.wagon.*  - Maven < 3.9 (Wagon transport): retries connection-level
#                    I/O errors only, never an HTTP error status.
#   aether.*       - Maven >= 3.9 (native transport): retries the listed HTTP
#                    status codes as well (default is only 429,503).
MVN_FLAGS = -Dcmake=false -DskipTests \
            -Dmaven.wagon.http.retryHandler.count=5 \
            -Daether.connector.http.retryHandler.count=5 \
            -Daether.connector.http.retryHandler.serviceUnavailable=429,500,502,503,504

# A single bad download aborts Maven, so optionally retry the whole
# invocation. Off by default (one attempt) because the loop retries on any
# failure, including compile errors, and a developer should see those right
# away. CI sets MVN_ATTEMPTS=4 in the workflow environment; developers on an
# unreliable network can run "make MVN_ATTEMPTS=4".
# Maven Central rate-limits shared CI runner IPs (HTTP 429), and the limit
# persists for a while, so the wait doubles before each retry: 30s, 60s, 120s.
# Maven caches a failed artifact lookup (.lastUpdated) and will not re-check
# it for 24h, so retries pass -U to force a fresh check.
MVN_ATTEMPTS ?= 1
MVN_RETRY_WAIT ?= 30

all:
	@echo "[32mBuilding java application...[0m"
	@n=1; \
	wait=${MVN_RETRY_WAIT}; \
	UPDATE_FLAG=""; \
	until ${MVN} package -q $$UPDATE_FLAG ${MVN_FLAGS}; do \
	    if [ $$n -ge ${MVN_ATTEMPTS} ]; then \
	        echo "[31mmaven failed after $$n attempts[0m"; exit 1; \
	    fi; \
	    echo "[33mmaven attempt $$n failed, retrying with -U in $$wait s...[0m"; \
	    UPDATE_FLAG="-U"; \
	    n=$$((n+1)); sleep $$wait; wait=$$((wait*2)); \
	done

javadoc:
	${MVN} javadoc:javadoc

test:
	@${MVN} test -Dcmake=false

clean:
	rm -rf ${JAVA_BUILD_DIR}
	@echo java build directory cleaned.
