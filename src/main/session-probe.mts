/** Runs only inside the isolated school origin. A login page can return HTTP 200. */
export async function probeSession(): Promise<boolean> {
  await fetch('/includes/stayalive_do.jsp', {
    method: 'POST',
    credentials: 'include',
    signal: AbortSignal.timeout(15000),
  });
  const response = await fetch('/courselist.jsp?courseID=0', {
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401 || response.status === 403) return false;
  if (!response.ok) throw new Error('network');
  const html = await response.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (doc.querySelector('input[type="password"]')) return false;
  return [...doc.querySelectorAll('a[href*="courseID="], .dropdown-item-course')].some((el) => {
    const id =
      el.getAttribute('value') ||
      new URL(el.getAttribute('href') || '/', location.origin).searchParams.get('courseID');
    return id && /^\d+$/.test(id) && id !== '0' && !!el.textContent.trim();
  });
}
