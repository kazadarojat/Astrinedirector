# Astrine Test Directory

This directory contains unit, API, and media-pipeline tests for Astrine Director.
Most controller/service tests cover the MoneyPrinterTurbo-derived production
engine; `test_studio_*.py` cover Astrine Studio's local server and workflows.

## Directory Structure

- `services/test_studio_auto.py`: prompt planning, script package, and one-prompt flow
- `services/test_studio_doctor.py`: readiness diagnostics and local model integrity
- `services/test_studio_production.py`: chapter rendering and media export
- `services/test_studio_edit_agent.py`: AI timeline planning
- `services/test_studio_media_ai.py`: project packages and provider configuration
- `services/test_studio_server.py`: local-origin protection, job cancellation, health checks
- `services/test_*.py`: production engine services and controllers
- `test_main.py`: application entry point

## Running Tests

The CI suite uses pytest, which also collects the existing `unittest.TestCase`
tests. From the repository root:

```bash
# Run all tests
uv run python -X utf8 -m pytest -q test

# Run all Astrine Studio tests
uv run python -X utf8 -m pytest -q \
  test/services/test_studio_auto.py \
  test/services/test_studio_doctor.py \
  test/services/test_studio_edit_agent.py \
  test/services/test_studio_media_ai.py \
  test/services/test_studio_production.py \
  test/services/test_studio_server.py

# Run one file or one test
uv run python -X utf8 -m pytest -q test/services/test_studio_server.py
uv run python -X utf8 -m pytest -q test/services/test_studio_server.py::test_cancel_running_job_cleans_partial_output
```

Local Windows venv without `uv`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q test/services/test_studio_server.py
```

Studio render tests require `ffmpeg` and `ffprobe`; they are skipped when the
tools are unavailable. Install `pypdf` and `fal-client` (see
`requirements-studio.txt`) before collecting the full Studio suite. On Windows,
add `--basetemp C:/tmp/astrine-studio-tests` if pytest's default temporary
folder exceeds the 260-character path limit in render tests.

To run the branch coverage check used by CI:

```bash
uv run python -X utf8 -m coverage run -m pytest -q test
uv run python -m coverage report
```

Live provider tests are skipped by default. To run tests that may call external
TTS or LLM services, set `MPT_RUN_INTEGRATION_TESTS=1` and provide the required
provider credentials.

## Adding New Tests

1. Name files `test_<domain>.py` and keep each file focused on one domain.
2. Use either pytest functions or `unittest.TestCase`; pytest collects both.
3. Mock external providers and network calls; render tests should use tiny
   generated fixtures and clean up temporary output.
4. Put shared media fixtures in `test/resources`.

## Test Resources

Place resource files required for testing in the `test/resources` directory.
