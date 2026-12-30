import logging
import re
import sys


SECRET_PATTERNS = re.compile(
    r"(password|secret|token|authorization|api[_-]?key|razorpay[_-]?signature)\s*[:=]\s*['\"]?[^\s'\",}]+",
    re.IGNORECASE,
)


class RedactingFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        msg = record.getMessage()
        if SECRET_PATTERNS.search(msg):
            record.msg = SECRET_PATTERNS.sub(lambda m: f"{m.group(1)}=[REDACTED]", msg)
            record.args = ()
        return True


def configure_logging() -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(
        logging.Formatter("%(asctime)s | %(levelname)-7s | %(name)s | %(message)s")
    )
    handler.addFilter(RedactingFilter())

    root = logging.getLogger()
    root.setLevel(logging.INFO)
    root.handlers.clear()
    root.addHandler(handler)
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
