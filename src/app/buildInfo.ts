import packageInfo from '../../package.json';
const env=(import.meta as ImportMeta & {env:{VITE_QAH_PREVIEW_ONLY?:string;VITE_QAH_STAGE_ONLY?:string;VITE_QAH_EMAIL_STAGE?:string;VITE_QAH_NATIVE_PRODUCTION?:string}}).env;
export const previewOnly=env.VITE_QAH_PREVIEW_ONLY==='true';
export const stageOnly=!previewOnly&&env.VITE_QAH_STAGE_ONLY==='true';
export const emailStage=stageOnly&&env.VITE_QAH_EMAIL_STAGE==='true';
export const appVersion=packageInfo.version;

export const nativeProduction=!previewOnly&&!stageOnly&&env.VITE_QAH_NATIVE_PRODUCTION==='true';
