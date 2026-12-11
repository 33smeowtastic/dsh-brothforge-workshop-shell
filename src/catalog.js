export const MODULE_IDS = Object.freeze(['intro','dial','particles','members','reminders','tasks','ledger','qa','lazy-tools']);

const release = (id, zh, en) => Object.freeze({
  id, packageName: '@brothforge/dsh-'+id, title: Object.freeze({zh,en}),
  latestVersion: '1.0.0', visible: true,
});

// Use stable protocol identifiers for future integrations without adding UI rows.
export const catalog = Object.freeze([
  release('intro','开场动画','Opening Animation'),
  release('particles','字符背景','Character Field'),
  release('dial','机械转盘','Mechanical Dial'),
  ...MODULE_IDS.slice(3).map(id=>Object.freeze({
    id, packageName:'@brothforge/dsh-'+id, latestVersion:null, visible:false,
  })),
]);

const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i;
export const isVersion = value => {
  if (typeof value !== 'string' || value.length > 128) return false;
  const match = semver.exec(value);
  return Boolean(match && !match[4]?.split('.').some(part=>/^0\d+$/.test(part)));
};
export function compareVersions(left,right) {
  if (!isVersion(left) || !isVersion(right)) return null;
  const a = semver.exec(left), b = semver.exec(right);
  const order = (x,y) => x < y ? -1 : x > y ? 1 : 0;
  for(let i=1;i<=3;i++) {
    const result = order(BigInt(a[i]),BigInt(b[i]));
    if(result) return result;
  }
  if(!a[4] || !b[4]) return order(!a[4],!b[4]);
  const x=a[4].split('.'),y=b[4].split('.');
  for(let i=0;i<Math.min(x.length,y.length);i++) {
    const xn=/^\d+$/.test(x[i]),yn=/^\d+$/.test(y[i]);
    const result=xn && yn ? order(BigInt(x[i]),BigInt(y[i])) : xn!==yn ? order(yn,xn) : order(x[i],y[i]);
    if(result) return result;
  }
  return order(x.length,y.length);
}
