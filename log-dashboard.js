(() => {
  const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
  window.renderLogDashboardSkeleton=container=>{
    container.replaceChildren();
    const root=make('div',undefined,'log-dashboard log-dashboard-skeleton');
    root.setAttribute('aria-hidden','true');
    const placeholder=(cls)=>make('div',undefined,'log-skeleton-block '+cls);
    root.append(placeholder('log-skeleton-intro'));
    const cards=make('div',undefined,'log-dashboard-cards');
    for(let i=0;i<3;i++){
      const card=make('div',undefined,'log-dashboard-stat');
      card.append(placeholder('log-skeleton-label'),placeholder('log-skeleton-number'),placeholder('log-skeleton-unit'));
      cards.append(card);
    }
    root.append(cards);
    const grid=make('div',undefined,'log-dashboard-grid');
    for(let i=0;i<3;i++){
      const chart=make('section',undefined,'log-dashboard-chart');
      chart.append(placeholder('log-skeleton-label'),placeholder('log-skeleton-plot'),placeholder('log-skeleton-axis'));
      grid.append(chart);
    }
    root.append(grid);container.append(root);
  };
  window.renderLogDashboard=(container,data)=>{
    container.replaceChildren();
    const root=make('div',undefined,'log-dashboard');
    const description=make('p','直近30日・日本時間。集計は最大60秒キャッシュします。日別来客数の合計は延べブラウザ日数です。同じブラウザの別日の訪問は重複します。');
    root.append(description);
    if(data.pageGrouping)root.append(make('p','同じページの集計設定を反映しています。集計対象は '+Number(data.pageCount||0).toLocaleString('ja-JP')+'ページ。クリック総数は合算し、元の履歴は変更しません。','log-dashboard-note'));
    const sources=new Set(['VisitorLoginLogs','ClickLogs','VisitorCounterVisits']);
    const truncated=(data.truncated||[]).filter(name=>sources.has(name));
    const missing=(data.missing||[]).filter(name=>sources.has(name));
    if(truncated.length)root.append(make('p','各ログの最新50,000行を集計しています。上限より前の記録は含まれません：'+truncated.join(', '),'log-dashboard-warning'));
    if(missing.length)root.append(make('p','まだ記録がないデータ：'+missing.join(', '),'log-dashboard-note'));
    const fields=[['logins','ログイン回数','回'],['visitors','日別来客数の合計','ブラウザ日'],['clicks','リンクのクリック','回']];
    const cards=make('div',undefined,'log-dashboard-cards');
    fields.forEach(([key,label,unit])=>{const card=make('div',undefined,'log-dashboard-stat');card.append(make('span',label),make('strong',(data.totals[key]||0).toLocaleString('ja-JP')),make('small',unit));cards.append(card);});
    root.append(cards);
    const grid=make('div',undefined,'log-dashboard-grid');
    fields.forEach(([key,label,unit])=>{
      const section=make('section',undefined,'log-dashboard-chart');
      section.append(make('h3',label+'の日別推移'));
      const max=Math.max(1,...data.days.map(d=>d[key]||0));
      section.append(make('small','最大 '+max.toLocaleString('ja-JP')+' '+unit));
      const graph=make('div',undefined,'log-dashboard-bars');
      const selected=make('p','棒を選ぶと日付と件数を表示します。','log-dashboard-selected');
      selected.setAttribute('role','status');
      data.days.forEach(d=>{
        const button=make('button',undefined,'log-dashboard-bar');
        button.type='button';button.style.setProperty('--bar-height',((d[key]||0)/max*100)+'%');
        const text=d.date+'：'+(d[key]||0)+' '+unit;
        button.title=text;button.setAttribute('aria-label',text);
        button.append(make('span',undefined,'log-dashboard-bar-fill'));
        button.addEventListener('click',()=>{selected.textContent=text;});
        graph.append(button);
      });
      const axis=make('div',undefined,'log-dashboard-axis');axis.append(make('span',data.days[0].date),make('span',data.days[data.days.length-1].date));
      section.append(graph,axis,selected);grid.append(section);
    });
    let rankingId=0;
    function ranking(title,items,group='usage',options={}) {
      const visitors=group==='visitor-clicks';
      const clicks=group==='clicks'||visitors;
      items=Array.isArray(items)?items:[];
      if(clicks){
        items=items.filter(item=>item&&typeof item.count==='number'&&Number.isFinite(item.count)&&item.count>0).slice().sort((a,b)=>b.count-a.count||String(a.label).localeCompare(String(b.label),'ja')||String(a.browserId||'').localeCompare(String(b.browserId||'')));
        let rank=0,lastCount;
        items=items.map((item,i)=>{if(item.count!==lastCount)rank=i+1;lastCount=item.count;return {...item,rank};});
      }
      const section=make('section',undefined,'log-dashboard-chart');section.dataset.group=group;section.append(make('h3',title));
      if(visitors){
        section.append(make('small',(options.period==='all'?'累計（保存されている全履歴）':'直近30日・日本時間')+'・ブラウザIDごとのクリック回数。名前は現在の登録情報を使用し、同数は同順位です。','log-dashboard-rank-caption'));
        if(options.period==='all')section.append(make('p','現行の集計APIに利用者別30日集計がないため、累計を表示しています。','log-dashboard-note'));
        if(options.unidentified>0)section.append(make('p','識別できないクリック '+Number(options.unidentified).toLocaleString('ja-JP')+'回は順位から除外しています。','log-dashboard-note'));
      }else if(clicks)section.append(make('small','直近30日・クリック回数の多い順'+(data.pageGrouping?'（同じページを合算）':'')+'。同数は同順位。','log-dashboard-rank-caption'));
      if(!items.length)section.append(make('p',options.status||'集計対象の記録がありません。'));
      const max=items.reduce((value,item)=>Math.max(value,item.count),1);
      const rows=make('div',undefined,'log-dashboard-rank-scroll');
      const first=make('div',undefined,'log-dashboard-rank-batch');
      const rest=make('div',undefined,'log-dashboard-rank-batch');
      const more=make('button','もっと見る','btn log-dashboard-rank-more');
      more.type='button';
      const rowId='log-dashboard-rank-'+(++rankingId);
      rows.id=rowId;
      rows.setAttribute('role','region');rows.setAttribute('aria-label',title);
      more.setAttribute('aria-controls',rowId);more.setAttribute('aria-expanded','false');
      const addRows=(host,list)=>{for(const item of list){
        const row=make('div',undefined,'log-dashboard-rank');
        if(clicks){
          const rank=make('span',item.rank+'位','log-dashboard-rank-position');
          const name=make('span',item.label,'log-dashboard-rank-name');
          if(visitors&&item.browserId&&item.label!==item.browserId)name.append(make('small',item.browserId,'log-dashboard-rank-browser'));
          row.append(rank,name,make('b',item.count.toLocaleString('ja-JP')+'回','log-dashboard-rank-count'));
        }else row.append(make('span',item.label),make('b',item.count.toLocaleString('ja-JP')+'件'));
        const meter=make('div',undefined,'log-dashboard-meter'),fill=make('span');
        fill.style.width=(item.count/max*100)+'%';meter.append(fill);row.append(meter);host.append(row);
      }};
      addRows(first,items.slice(0,10));rows.append(first);section.append(rows,more);
      more.hidden=items.length<=10;
      const collapsedLabel='もっと見る（残り'+Math.max(0,items.length-10)+'件）';
      more.textContent=collapsedLabel;
      more.onclick=()=>{
        if(more.getAttribute('aria-expanded')==='true'){
          rows.scrollTop=0;rest.remove();rows.classList.remove('is-expanded');
          rows.style.height='';rows.removeAttribute('tabindex');
          more.setAttribute('aria-expanded','false');more.textContent=collapsedLabel;
          return;
        }
        // Lock the viewport to the exact height of its original ten rows BEFORE expanding.
        const originalHeight=rows.getBoundingClientRect().height;
        if(!originalHeight)return;
        rows.style.height=originalHeight+'px';
        if(!rest.childElementCount)addRows(rest,items.slice(10));
        rows.append(rest);rows.classList.add('is-expanded');rows.tabIndex=0;
        more.setAttribute('aria-expanded','true');more.textContent='表示を戻す';
        const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        const nextTop=first.getBoundingClientRect().height;
        if(typeof rows.scrollTo==='function')rows.scrollTo({top:nextTop,behavior:reduced?'auto':'smooth'});else rows.scrollTop=nextTop;
      };
      if(clicks)grid.prepend(section);else grid.append(section);
      return section;
    }
    ranking('ページ別クリック数ランキング',data.topLinks,'clicks');
    let visitorSection;
    function updateVisitorRanking(items,options={}){
      if(visitorSection)visitorSection.remove();
      visitorSection=ranking('利用者別クリック数ランキング',items,'visitor-clicks',options);
    }
    updateVisitorRanking(data.topVisitors,{period:Array.isArray(data.topVisitors)?'30':'all',unidentified:data.unidentifiedVisitorClicks,status:Array.isArray(data.topVisitors)?'':'利用者別のクリック数を取得中…'});
    ranking('学校別の操作数（現在の登録情報）',data.schoolActivity);
    ranking('フィルター別の操作数（現在の登録情報）',data.filterActivity);
    ranking('時間帯別の操作数（日本時間）',data.hourlyActivity);
    root.append(grid);
    root.append(make('p','学校別・フィルター別・時間帯別の操作数はログイン＋クリックです。分類は現在の登録情報で、当時の設定ではありません。'));
    const details=make('details');details.append(make('summary','日別の数値を表で確認'));
    const scroll=make('div',undefined,'log-dashboard-table');const table=make('table');const head=make('thead'),headRow=make('tr');
    ['日付','ログイン回数','来客ブラウザ数','クリック回数'].forEach(label=>{const th=make('th',label);th.scope='col';headRow.append(th);});head.append(headRow);
    const body=make('tbody');data.days.slice().reverse().forEach(d=>{const row=make('tr');[d.date,d.logins,d.visitors,d.clicks].forEach(v=>row.append(make('td',v)));body.append(row);});table.append(head,body);scroll.append(table);details.append(scroll);root.append(details);
    root.append(make('small','集計日時：'+new Date(data.generatedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})));
    container.append(root);
    return updateVisitorRanking;
  };
})();

