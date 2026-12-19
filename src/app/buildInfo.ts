import packageInfo from '../../package.json';
const env=(import.meta as ImportMeta & {env:{VITE_QAH_PREVIEW_ONLY?:string}}).env;
export const previewOnly=env.VITE_QAH_PREVIEW_ONLY==='true';
export const appVersion=packageInfo.version;
