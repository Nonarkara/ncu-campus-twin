const glyphPath = 'tiles\\.openfreemap\\.org/fonts/[^/?#\\s]+/\\d+-\\d+\\.pbf';
const glyphUrl = new RegExp(`^https://${glyphPath}$`);
const glyphCorsMessage = new RegExp(`^(?:Fetch API cannot load )?(?:https://|/{1,2})(${glyphPath}) due to access control checks\\.$`);

export function isOpenFreeMapGlyph(url) {
  return glyphUrl.test(url);
}

export function releaseBrowserIssues(pageErrors, glyphRequestFailures, blockedConnections) {
  const failedGlyphUrls = new Set(glyphRequestFailures
    .filter(failure => 'reason' in failure && isOpenFreeMapGlyph(failure.url))
    .map(failure => failure.url));
  const externalGlyphErrors = [];
  const unexpectedErrors = [];

  for (const message of pageErrors) {
    const path = glyphCorsMessage.exec(message)?.[1];
    if (path && failedGlyphUrls.has(`https://${path}`)) externalGlyphErrors.push(message);
    else unexpectedErrors.push(message);
  }

  return {
    unexpectedErrors,
    blockedConnections,
    glyphService: { requestFailures: glyphRequestFailures, pageErrors: externalGlyphErrors },
  };
}
