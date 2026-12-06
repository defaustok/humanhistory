/**
 * Inline, render-blocking script for the root layout: decides before first
 * paint whether the first-load intro plays (see lib/intro.ts). It marks
 * <html data-intro="pending"> so the server-rendered page waits hidden rather
 * than flashing, once per browser session, never under reduced motion, and
 * gives up after 3 s so a slow or failed hydration still shows the page.
 */
export const INTRO_SCRIPT = `(function(){try{var d=document.documentElement;if(matchMedia("(prefers-reduced-motion: reduce)").matches||sessionStorage.getItem("hh-intro"))return;sessionStorage.setItem("hh-intro","1");d.dataset.intro="pending";setTimeout(function(){if(d.dataset.intro==="pending")d.dataset.intro="done"},3000)}catch(e){}})();`;
