export function isMobileUA(ua = navigator.userAgent || '', uaMobile = !!(navigator as any).userAgentData?.mobile): boolean {
  return uaMobile || /Android|iPhone|iPod|Windows Phone|HarmonyOS|OpenHarmony|Mobile|Feiniu|fnOS/i.test(ua);
}

export function isMobileClient(): boolean {
  const sp = new URLSearchParams(location.search);
  const flag = (sp.get('mobile') || '').toLowerCase();
  if (flag === '1' || flag === 'true' || flag === 'yes') return true;
  if (flag === '0' || flag === 'false' || flag === 'no' || sp.get('desktop') === '1') return false;
  return isMobileUA() || window.innerWidth < 768;
}

export function computeMobileFitScale(o: { phone: boolean; innerWidth: number; screenW: number; screenH: number; vvScale: number }): number {
  if (!o.phone) return 1;
  const clamp = (v: number) => Math.max(1, Math.min(4, v));
  if (o.vvScale > 0.05 && o.vvScale < 0.88) return clamp(1 / o.vvScale);
  if (o.innerWidth <= 600) return 1;
  const sw = o.screenW || 0;
  const sh = o.screenH || 0;
  let target = 390;
  if (sw >= 320 && sw <= 600) target = sw;
  else if (sh >= 320 && sh <= 600) target = Math.max(sw, sh);
  if (o.innerWidth < target * 1.12) return 1;
  return clamp(o.innerWidth / target);
}

export function mobileFitScale(): number {
  return computeMobileFitScale({
    phone: isMobileUA(),
    innerWidth: window.innerWidth || 0,
    screenW: window.screen?.width || 0,
    screenH: window.screen?.height || 0,
    vvScale: window.visualViewport?.scale || 1,
  });
}
