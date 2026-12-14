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
  window.renderLogDashboard=(container,data,{createProfileShortcut}={})=>{
    container.replaceChildren();
    const root=make('div',undefined,'log-dashboard');
    const description=make('p','直近30日・日本時間。集計は最大60秒キャッシュします。日別来客数の合計は延べブラウザ日数です。同じブラウザの別日の訪問は重複します。');
    root.append(description);
    if(data.pageGrouping)root.append(make('p','同じページの集計設定を反映しています。集計対象は '+Number(data.pageCount||0).toLocaleString('ja-JP')+'ページ。クリック総数は合算し、元の履歴は変更しません。','log-dashboard-note'));
    const sources=new Set(['VisitorLoginLogs','ClickLogs','VisitorCounterVisits','RightSidebarUsage']);
    const truncated=(data.truncated||[]).filter(name=>sources.has(name));
    const missing=(data.missing||[]).filter(name=>sources.has(name));
    if(truncated.length)root.append(make('p','各ログの最新50,000行を集計しています。上限より前の記録は含まれません：'+truncated.join(', '),'log-dashboard-warning'));
    if(missing.length)root.append(make('p','まだ記録がないデータ：'+missing.join(', '),'log-dashboard-note'));
    const fields=[['logins','ログイン回数','回'],['visitors','日別来客数の合計','ブラウザ日'],['clicks','リンクのクリック','回']];
    const cards=make('div',undefined,'log-dashboard-cards');
    fields.forEach(([key,label,unit])=>{const card=make('div',undefined,'log-dashboard-stat');card.append(make('span',label),make('strong',(data.totals[key]||0).toLocaleString('ja-JP')),make('small',unit));cards.append(card);});
    root.append(cards);
    const side=make('section',undefined,'log-dashboard-chart');
    side.append(make('h3','右サイドバーの表示時間'));
    const formatTime=ms=>{
      const seconds=Math.max(0,Math.floor((Number(ms)||0)/1000));
      return (seconds>=3600?Math.floor(seconds/3600).toLocaleString('ja-JP')+'時間':'')+Math.floor(seconds%3600/60)+'分'+seconds%60+'秒';
    };
    if(typeof data.totals.rightSidebarVisitorMs!=='number')side.append(make('p','表示時間の集計にはGASの更新が必要です。'));
    else{
      const visitor=data.totals.rightSidebarVisitorMs||0,admin=data.totals.rightSidebarAdminMs||0;
      side.append(make('p','合計 '+formatTime(visitor+admin)),make('p','利用者 '+formatTime(visitor)+' ／ 管理者 '+formatTime(admin)),make('small','前面表示中の延べ時間です。動画再生時間や操作時間とは異なります。複数タブは別々に計測し、通信断・終了時の未送信分は含まれない場合があります。'));
      const disclosure=make('details');disclosure.append(make('summary','日別の表示時間'));
      const table=make('table'),head=make('thead'),tr=make('tr');
      ['日付','利用者','管理者','合計'].forEach(label=>{const th=make('th',label);th.scope='col';tr.append(th);});head.append(tr);table.append(head);
      const body=make('tbody');
      for(const day of data.days.slice().reverse()){
        const row=make('tr'),v=day.rightSidebarVisitorMs||0,a=day.rightSidebarAdminMs||0;
        [day.date,formatTime(v),formatTime(a),formatTime(v+a)].forEach(value=>row.append(make('td',value)));body.append(row);
      }
      table.append(body);const scroll=make('div',undefined,'log-dashboard-table');scroll.append(table);disclosure.append(scroll);side.append(disclosure);
    }
    root.append(side);
    const personal=make('section',undefined,'log-dashboard-chart log-sidebar-personal');
    personal.append(make('h3','右サイドバーの表示時間・利用者別'));
    if(!Array.isArray(data.rightSidebarByVisitor)){
      personal.append(make('p','利用者別の集計を表示するにはGASの新バージョンへの更新が必要です。'));
    }else{
      const entries=data.rightSidebarByVisitor;
      personal.append(make('p','直近30日・日本時間。ブラウザID単位で集計しています。'));
      const anonymous=Number(data.rightSidebarAnonymousVisitorMs)||0;
      if(anonymous>0)personal.append(make('p','利用者を特定できない旧記録：'+formatTime(anonymous)+'（個人別の集計から除外）','log-dashboard-note'));
      const tools=make('div',undefined,'log-sidebar-personal-tools');
      const search=make('input');search.type='search';search.placeholder='名前・ブラウザIDで検索';search.setAttribute('aria-label','利用者を検索');
      const sort=make('select');sort.setAttribute('aria-label','表示時間の並び順');
      for(const [key,label] of [['totalMs','30日間の合計順'],['todayMs','今日の合計順']]){
        const option=make('option',label);option.value=key;sort.append(option);
      }
      const summary=make('p');summary.setAttribute('role','status');
      tools.append(search,sort);personal.append(tools,summary);
      const table=make('table'),head=make('thead'),tr=make('tr');
      for(const label of ['順位','利用者','今日','直近30日','利用日数']){
        const th=make('th',label);th.scope='col';tr.append(th);
      }
      head.append(tr);table.append(head);const body=make('tbody');table.append(body);
      const scroll=make('div',undefined,'log-dashboard-table log-sidebar-personal-table');scroll.append(table);personal.append(scroll);
      function render(){
        const query=search.value.trim().toLocaleLowerCase('ja-JP'),key=sort.value==='todayMs'?'todayMs':'totalMs';
        const ranked=entries.slice().sort((a,b)=>b[key]-a[key]||b.totalMs-a.totalMs||a.browserId.localeCompare(b.browserId));
        const matches=ranked.map((item,index)=>({item,index})).filter(({item})=>[item.name,item.browserId].some(v=>String(v||'').toLocaleLowerCase('ja-JP').includes(query)));
        summary.textContent=matches.length+' / '+entries.length+' 利用者';
        body.replaceChildren();
        if(!matches.length){const row=make('tr'),cell=make('td','該当する利用者の表示記録がありません。');cell.colSpan=5;row.append(cell);body.append(row);}
        for(const {item,index} of matches){
          const row=make('tr'),user=make('td');
          const label=item.name||'名前未設定';
          const identity=typeof createProfileShortcut==='function'?createProfileShortcut(item,label):null;
          if(identity){identity.classList.add('visitor-profile-name','log-sidebar-profile-name');identity.title='利用者プロフィールを開く';identity.setAttribute('aria-label',label+'のプロフィールを開く');}
          user.append(identity||make('strong',label),make('small',item.browserId,'log-sidebar-browser-id'));
          row.append(make('td',String(index+1)),user,make('td',formatTime(item.todayMs)),make('td',formatTime(item.totalMs)),make('td',String(item.activeDays)+'日'));
          body.append(row);
        }
      }
      search.addEventListener('input',render);sort.addEventListener('change',render);render();
    }
    root.append(personal);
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
    function ranking(title,items,group='usage') {
      items=items||[];
      const section=make('section',undefined,'log-dashboard-chart');section.dataset.group=group;section.append(make('h3',title));
      if(!items.length)section.append(make('p','集計対象の記録がありません。'));
      const max=Math.max(1,...items.map(x=>x.count));
      const rows=make('div',undefined,'log-dashboard-rank-scroll');
      const first=make('div',undefined,'log-dashboard-rank-batch');
      const rest=make('div',undefined,'log-dashboard-rank-batch');
      const more=make('button','もっと見る','btn log-dashboard-rank-more');
      more.type='button';
      const rowId='log-dashboard-rank-'+grid.children.length;
      rows.id=rowId;
      rows.setAttribute('role','region');rows.setAttribute('aria-label',title);
      more.setAttribute('aria-controls',rowId);more.setAttribute('aria-expanded','false');
      const addRows=(host,list)=>{for(const item of list){
        const row=make('div',undefined,'log-dashboard-rank');
        row.append(make('span',item.label),make('b',item.count.toLocaleString('ja-JP')+'件'));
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
      grid.append(section);
    }
    ranking(data.pageGrouping?'クリックの多いページ ランキング（同じページを合算）':'クリックの多いリンク ランキング',data.topLinks);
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
  };
})();

