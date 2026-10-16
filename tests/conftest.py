import sys
import os
from pathlib import Path
import pytest

# Get the absolute path to the project's 'src' directory
src_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'src'))
sys.path.insert(0, src_dir)

pytest_plugins = 'sphinx.testing.fixtures'

@pytest.fixture(scope='session')
def rootdir():
    # standard setup for sphinx testing roots
    return Path(__file__).parent.resolve() / 'roots'