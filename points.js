// SSCL automatic scoring: 50.00 at #1, 10.00 at #25; extended levels earn less.
// Display decimals in a smaller font without changing the underlying score.
(function (global) {
  function pointsForRank(rank) {
    rank = Math.floor(Number(rank));
    if (!Number.isFinite(rank) || rank < 1) return 0;
    let value;
    if (rank <= 25) {
      value = 10 + 40 * Math.pow((25 - rank) / 24, 1.35);
    } else {
      value = 1 + 8.75 * Math.exp(-(rank - 26) / 32);
    }
    return Math.round(value * 100) / 100;
  }
  function isLegacy(level) {
    return !!level && (level.legacy === true || Number(level.rank) >= 76);
  }
  // Main List progress earns partial points: 10% at the minimum
  // qualifying percentage, scaling to 50% at 99%, and 100% for a completion.
  function pointsForProgress(level, percent) {
    if (!level || isLegacy(level)) return 0;
    const rank = Math.floor(Number(level.rank));
    const fullPoints = pointsForRank(rank);
    const progress = Number(percent);
    if (!Number.isFinite(progress) || progress < 0) return 0;
    if (progress >= 100) return fullPoints;
    // Extended List levels only award points for a full completion.
    if (rank > 25) return 0;
    const requirement = Number(level.listPercent);
    const minimum = Number.isFinite(requirement) ? Math.max(0, Math.min(100, requirement)) : 56;
    if (progress < minimum) return 0;
    if (progress >= 99) return Math.round(fullPoints * 0.5 * 100) / 100;
    const fraction = minimum >= 99 ? 0 : (progress - minimum) / (99 - minimum);
    const multiplier = 0.1 + 0.4 * Math.max(0, Math.min(1, fraction));
    return Math.round(fullPoints * multiplier * 100) / 100;
  }
  function bestRecordPercent(level, playerName) {
    const records = Array.isArray(level && level.records) ? level.records : [];
    return records.reduce((best, record) => {
      if (!record || record.player !== playerName) return best;
      const percent = Number(record.percent);
      return Number.isFinite(percent) ? Math.max(best, percent) : best;
    }, 0);
  }
  function pointsForPlayerLevel(level, playerName) {
    if (!level || isLegacy(level)) return 0;
    if (level.verifier === playerName) return pointsForRank(level.rank);
    const isVictor = Array.isArray(level.victors) && level.victors.includes(playerName);
    const bestRecord = bestRecordPercent(level, playerName);
    return pointsForProgress(level, isVictor ? 100 : bestRecord);
  }
  function applyPoints(levels) {
    if (!Array.isArray(levels)) return levels;
    for (const level of levels) {
      if (isLegacy(level)) {
        level.points = 0;
        level.victors = [];
        delete level.positionHistory;
      } else {
        level.points = pointsForRank(level.rank);
      }
    }
    return levels;
  }
  function formatPoints(points) {
    return (Number(points) || 0).toFixed(2);
  }
  function formatPointsHTML(points) {
    const [whole, fraction] = formatPoints(points).split('.');
    return `<span class="points-number">${whole}<span class="points-fraction">.${fraction}</span></span>`;
  }
  global.SSCLPoints = { pointsForRank, pointsForProgress, bestRecordPercent, pointsForPlayerLevel, isLegacy, applyPoints, formatPoints, formatPointsHTML, MAIN_LIST_END: 25 };
})(window);
