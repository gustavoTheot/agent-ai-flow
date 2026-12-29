/* Runs before the page is drawn, so a chosen theme does not flash. Empty means: follow the system. */
document.documentElement.dataset.theme = localStorage.getItem('torre:theme') ?? '';
