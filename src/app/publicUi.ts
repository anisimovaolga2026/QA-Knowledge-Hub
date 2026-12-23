const ukPlural = new Intl.PluralRules('uk');
export function materialCountLabel(count:number):string {
  if(count===0) return 'Матеріали ще не імпортовано';
  const form=ukPlural.select(count);
  const noun=form==='one'?'матеріал':form==='few'?'матеріали':'матеріалів';
  return `${count} ${noun}`;
}
export function showEmptyGlossary(status:string,count:number):boolean {
  return status==='ready' && count===0;
}
