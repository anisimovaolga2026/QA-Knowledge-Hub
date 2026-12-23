import test from 'node:test';
import assert from 'node:assert/strict';
import {materialCountLabel,showEmptyGlossary} from '../src/app/publicUi.ts';
test('empty category preserves useful zero-state copy',()=>assert.equal(materialCountLabel(0),'Матеріали ще не імпортовано'));
test('Ukrainian material counts handle singular, few, many and teen exceptions',()=>{
 const expected={1:'матеріал',2:'матеріали',3:'матеріали',4:'матеріали',5:'матеріалів',11:'матеріалів',12:'матеріалів',14:'матеріалів',21:'матеріал',22:'матеріали',25:'матеріалів',101:'матеріал',111:'матеріалів'};
 for(const [count,noun] of Object.entries(expected))assert.equal(materialCountLabel(Number(count)),count+' '+noun);
});
test('glossary empty state only after successful load with zero terms',()=>{
 assert.equal(showEmptyGlossary('ready',0),true);
 for(const status of ['loading','error','ready'])assert.equal(showEmptyGlossary(status,1),false);
 for(const status of ['loading','error'])assert.equal(showEmptyGlossary(status,0),false);
});
