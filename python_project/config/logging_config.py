"""Structured logging setup for pipeline scripts and CLI tools."""

from __future__ import annotations

import logging
import sys

from config.settings import LOG_LEVEL


def get_logger(name: str) -> logging.Logger:
    """Return a configured logger writing formatted lines to stdout."""
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        formatter = logging.Formatter(
            fmt="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        )
        handler.setFormatter(formatter)
        logger.addHandler(handler)
    logger.setLevel(getattr(logging, LOG_LEVEL, logging.INFO))
    logger.propagate = False
    return logger
