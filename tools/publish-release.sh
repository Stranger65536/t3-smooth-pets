#!/usr/bin/env bash
set -euo pipefail

tag="v${RELEASE_VERSION:?Missing release version}"
standard="release-assets/t3-smooth-pets-${RELEASE_VERSION}.zip"
agent="release-assets/t3-smooth-pets-${RELEASE_VERSION}-agent.zip"

if [[ "$(node tools/bump-release-version.cjs)" != "$RELEASE_VERSION" ]]; then
  echo 'The package version differs from the release version.' >&2
  exit 1
fi

for archive in "$standard" "$agent"; do
  unzip -tq "$archive"
  unzip -p "$archive" plugin.json | node -e '
    const manifest = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    if (manifest.version !== process.env.RELEASE_VERSION) process.exit(1);
  '
done

git fetch origin main --tags
main=$(git rev-parse refs/remotes/origin/main)
if git show-ref --verify --quiet "refs/tags/$tag"; then
  release_commit=$(git rev-parse "refs/tags/$tag^{commit}")
  if [[ "$main" != "$release_commit" ]]; then
    echo 'The release tag is no longer at the tip of main. Skipping this run.'
    exit 0
  fi
  if [[ "$(git rev-parse "$release_commit^")" != "$GITHUB_SHA" ||
        "$(git diff --name-only "$GITHUB_SHA" "$release_commit")" != plugin.json ]] ||
     ! git show "$release_commit:plugin.json" | cmp -s - plugin.json; then
    echo "Existing tag $tag does not match this build." >&2
    exit 1
  fi
else
  if [[ "$main" != "$GITHUB_SHA" ]]; then
    echo 'A newer commit reached main. Skipping this release in favor of the newer build.'
    exit 0
  fi
  git add -- plugin.json
  git -c user.name='github-actions[bot]' \
      -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
      commit -m "$tag Release Smooth Pets"
  git tag "$tag"
  git push --atomic origin HEAD:refs/heads/main "refs/tags/$tag"
fi

if draft=$(gh release view "$tag" --json isDraft --jq .isDraft 2>/dev/null); then
  if [[ "$draft" == false ]]; then
    echo "$tag is already published."
    exit 0
  fi
else
  gh release create "$tag" --verify-tag --draft --title "T3 Smooth Pets $tag" \
    --generate-notes --notes-file - <<'EOF'
Install the standard extension ZIP via **T3EX → Settings → Extensions → Upload ZIP**.
Use the optional agent-enabled ZIP for direct custom-pet dispatch on a host with the local-agent patch.
EOF
fi

gh release upload "$tag" "$standard#Standard extension ZIP" "$agent#Optional agent-enabled ZIP" --clobber
gh release edit "$tag" --draft=false --latest
