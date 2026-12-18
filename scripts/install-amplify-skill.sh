#!/bin/sh
set -eu

aws --version
aws agent-toolkit add-skill --skill-name aws-amplify --skill-version v3 --agent codex
aws agent-toolkit list-installed-skills
