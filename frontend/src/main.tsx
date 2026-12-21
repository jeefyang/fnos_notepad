import { useEffect, useState } from 'preact/hooks';
import { render } from 'preact';
import { isMobileClient } from './mobileDetect';
import './styles.css';

const loadDesktop = () => import('./app');
const loadMobile = () => import('./components/MobileApp');

function Root() {
  const [mobile, setMobile] = useState(() => isMobileClient());
  const [Comp, setComp] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const onResize = () => setMobile(isMobileClient());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let alive = true;
    setErr(null);
    const load = mobile ? loadMobile().then((m) => m.MobileApp) : loadDesktop().then((m) => m.App);
    load.then((c) => { if (alive) setComp(() => c); }).catch((e) => { if (alive) setErr(String(e)); });
    return () => { alive = false; };
  }, [mobile]);

  if (Comp) return <Comp />;
  return (
    <div class="boot-screen">
      <img src="./app-icon.svg" alt="肥牛文本" class="boot-logo" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
      <div class="boot-name">肥牛文本</div>
      <div class="boot-sub">{err ? `界面加载失败：${err}` : <><span class="spinner sm" /> 正在加载界面…</>}</div>
    </div>
  );
}

render(<Root />, document.getElementById('app')!);
