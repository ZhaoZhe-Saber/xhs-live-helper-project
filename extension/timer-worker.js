// Dedicated Worker timers are not subject to Chrome's hidden-tab intensive
// wake-up throttling. Content-script sleeps use this worker so switching and
// lottery waits stay accurate even when the control tab is in the background.
self.onmessage=e=>{
  const d=e.data||{};
  const id=d.id;
  const ms=Math.max(0,Math.min(600000,Number(d.ms)||0));
  setTimeout(()=>self.postMessage(id),ms);
};
