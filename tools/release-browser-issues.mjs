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

/** Total the tolerated glyph-provider faults so a release record shows them without digging. */
export function glyphServiceSummary(journeys, expectedEngines) {
  const engines = [];
  const missingEngines = [];
  let requestFailures = 0;
  let pageErrors = 0;
  for (const engine of expectedEngines) {
    const service = journeys.find(journey => journey.engine === engine)?.glyphService;
    if (!service) {
      missingEngines.push(engine);
      continue;
    }
    if (service.requestFailures.length || service.pageErrors.length) engines.push(engine);
    requestFailures += service.requestFailures.length;
    pageErrors += service.pageErrors.length;
  }
  const status = missingEngines.length ? 'incomplete' : engines.length ? 'provider-degraded' : 'clean';
  return { status, requestFailures, pageErrors, engines, missingEngines };
}
