import {previewOnly,stageOnly,nativeProduction} from './app/buildInfo';
import {createRoot} from 'react-dom/client';
import {StrictMode} from 'react';
import {createHashRouter,RouterProvider} from 'react-router-dom';
import {App} from './app/App';
import {ContentProvider} from './features/knowledge/Content';
import {apply,parsePreferences,key} from './features/appearance/theme';
import './styles/main.css';
import {bootstrapAuth} from './features/workspace/authBootstrap';
import {bootstrapGoogleCallback} from './features/workspace/googlePrivateClient';
let stored:null|string=null;try{stored=localStorage.getItem(key);}catch{/* storage unavailable */}
const initial=parsePreferences(stored);apply(initial,matchMedia('(prefers-color-scheme: dark)').matches,document.documentElement);
async function start(){if(!previewOnly&&(stageOnly||nativeProduction||!await bootstrapGoogleCallback()))await bootstrapAuth();
const router=createHashRouter([{path:'*',element:<ContentProvider><App initial={initial}/></ContentProvider>}]);
createRoot(document.getElementById('root')!).render(<StrictMode><RouterProvider router={router}/></StrictMode>);
} void start();
