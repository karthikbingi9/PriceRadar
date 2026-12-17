const APPROVED_HOSTS = ['www.amazon.in', 'amazon.in', 'www.flipkart.com', 'flipkart.com'];

chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const statusEl = document.getElementById('status');
  const openLink = document.getElementById('openLink');
  const activeUrl = tabs?.[0]?.url;
  if (!activeUrl) {
    statusEl.textContent = 'Open an Amazon.in or Flipkart.com product page to check its PriceRadar history.';
    return;
  }
  try {
    const parsed = new URL(activeUrl);
    if (!APPROVED_HOSTS.includes(parsed.hostname)) {
      statusEl.textContent = 'Active page is outside Amazon.in / Flipkart.com.';
      return;
    }
    statusEl.textContent = `Detected ${parsed.hostname} product URL. Click below to analyze variant history & Deal Score.`;
    openLink.href = `https://ais-pre-4a7bfy2zzqe6ctfegbnio4-986482671970.asia-east1.run.app/search?q=${encodeURIComponent(activeUrl)}`;
  } catch {
    statusEl.textContent = 'Unable to parse active tab URL.';
  }
});
