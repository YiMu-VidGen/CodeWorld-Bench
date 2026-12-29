// Keep the 12-configuration study separate from the original nine-agent film cohort.
(() => {
  'use strict';
  const data = window.CW_RESULTS;
  const state = { axis: 'C', sourceArm: '0',
    panel: 'task', order: 'overall', edits: '0' };
  let zh = false;
  const t = (en, cn) => zh ? cn : en;
  const sign = n => +n > 0 ? '+' + n : n;
  const white = () => t('White', '白模');
  const tex = () => t('Textured', '贴图');
  const direct = () => t('Direct', '直生');
  const generator = () => t('Generator', '生成器');
  const source = () => t('Coding agent', '编程智能体');
  const scopes = () => ({49: t('49 available', '可用 49 项'), 39: t('39 shared', '共同 39 项')});
  const arms = () => [white(), tex()];
  const paper = table => `<span class="pr-table-ref">${t('Table ', '表 ')}${table}</span>`;
  const csv = (slug, label) => `<a class="pr-paper" href="assets/paper/CW-Bench-${slug}.csv" download>${label} · CSV ↓</a>`;
  const formatCI = v => String(v).replace(/,(\S)/, ', $1');
  const note = (text, ...refs) => `<p class="pr-note">${text} ${refs.join(' ')}</p>`;
  const intro = text => `<p class="pr-intro">${text}</p>`;
  const group = (key, label, options) => `<div class="pr-group" role="group" aria-label="${label}">${Object.entries(options).map(([id, item]) =>
    `<button type="button" data-pr="${key}" data-value="${id}" aria-pressed="${id === state[key]}">${item}</button>`).join('')}</div>`;
  const details = (id, title, content, cls='') => `<details data-pr-id="${id}" class="pr-more ${cls}"><summary>${title}</summary>${content}</details>`;
  const table = (headers, rows) => `<div class="pr-table"><table><thead><tr>${headers.map(h =>
    `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(([name, ...cells]) =>
    `<tr><th scope="row">${name}</th>${cells.map((c, i) => `<td><span aria-hidden="true">${headers[i+1]}</span>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const meter = (v, lo, hi, min=0, max=100) => {
    const pct = x => (x - min) * 100 / (max - min);
    return `<i class="pr-meter" aria-hidden="true" style="--dot:${pct(v)}%;--start:${pct(lo ?? 0)}%;--end:${pct(hi ?? v)}%;--zero:${pct(0)}%"></i>`;
  };

  function coding() {
    const {axis} = state;
    const axes = {C: t('Overall', '综合'), W: t('W · Program', 'W · 程序'), P: t('P · Guide task', 'P · 引导任务'), look: t('Guide appearance', '引导外观')};
    const ordered = [...data.coding].sort((a,b) => b[axis][0] - a[axis][0]);
    return intro(t('Including retries, 12 configurations delivered 588 playable programs across 49 settings. GPT-6.3 Astra and GPT-6.2 Astra differ by 0.86 points overall. Their unresolved-item bounds overlap.',
      '计入重试后，12 个配置在 49 个设置上共交付 588 个可回放程序。GPT-6.3 Astra 和 GPT-6.2 Astra 的综合分相差 0.86 分，两者的未决项上下界重叠。')) +
      `<div class="pr-controls">${group('axis', t('Sort by score', '按分数排序'), axes)}
       <span class="pr-caption">${axis === 'look' ? t('Mean of match, detail and appeal · 1–10 mapped to 0–100', '首帧匹配、细节与美感的均值 · 1–10 映射至 0–100') :
        t('0–100 · Dot = midpoint · Band = unresolved-item bounds', '0–100 · 圆点表示中点分，色带表示未决项上下界')}</span></div>
       <div class="pr-ranks">${ordered.map(row => {
        const [score, lo, hi] = axis === 'look' ? [row.look[0]] : row[axis];
        const summary = `<span class="pr-name">${row.name}</span>${meter(score,lo,hi)}<strong>${score}</strong>${lo ? `<small>${lo}–${hi}</small>` : ''}`;
        const info = [
          [t('Playable', '可回放'), row.run + '/49'],
          [t('W · Coverage', 'W · 覆盖率'), row.W[0] + ' · ' + row.wc + '%'],
          [t('Guide task · Coverage', '引导任务 · 覆盖率'), row.P[0] + ' · ' + row.pc + '%'],
          [axes.C, row.C[0]],
          [t('Opening match', '首帧匹配'), row.look[1]],
          [t('Detail', '细节'), row.look[2]],
          [t('Style', '美感'), row.look[3]],
          [t('Appearance mean', '外观均值'), row.look[0]]
        ];
        return details('rank-' + row.name, summary, `<div class="pr-readout"><b>${row.label}</b>
          ${info.map(([key,value]) => `<span>${key}<strong>${value}</strong></span>`).join('')}</div>`, axis === 'look' ? 'pr-look' : '');
      }).join('')}</div>` +
      note(t('Overall = 50% program + 30% guide task + 20% guide appearance. Settings have equal weight. Expand a row to see coverage, the share of applicable weight with a definite verdict.',
        '综合分按程序 50%、引导任务 30%、引导外观 20% 加权，各设置等权。展开行可查看已有明确判断的任务权重占比。'), paper(4), paper(19),
        `<a class="pr-paper" href="assets/paper/CW-Bench-coding.csv" download>${t('Construction scores · CSV ↓','构建分明细 · CSV ↓')}</a>`);
  }

  let selectedGuide = 0;
  function renderSummary() {
    const host = document.getElementById('studySummary');
    const models = ['Kling v4','Seedance 2.5','Wan 3.0','MiniMax H3','LynnReal-Omni','Cosmos 3 Super','Invoker-Render','SolarRenderer','Matrix-Game 4.0','StreamRender-H3'];
    const expanded = host.querySelector('#allPairs')?.open;
    const reference = models.map(name => data.methods.find(m => m.name === name).matched[0]);
    const guides = [[t('Reference program','参考程序'),...reference],...data.pairings];
    const bars = (rows, accent) => rows.map(([name,value],i) =>
      `<div class="score-line ${i===accent?'lead':''}"><span>${name}</span><i style="--score:${value}%"></i><b>${value}</b></div>`).join('');
    host.innerHTML = `<div class="study-links"><span>YIMU　 /　 CODEWORLD-BENCH</span>
      <a href="https://arxiv.org/abs/2612.45348" target="_blank" rel="noopener">arXiv ↗</a>
      <a href="https://github.com/YiMu-VidGen/CodeWorld-Bench" target="_blank" rel="noopener">GitHub ↗</a>
      <a href="https://huggingface.co/datasets/YiMu-VidGen/CodeWorld-Bench" target="_blank" rel="noopener">${t('Dataset','数据集')} ↗</a>
      <a href="#gallery">${t('Gallery','图库')} ↘</a>
      <a href="#findings">${t('Findings','主要发现')} ↘</a>
      <a href="#citation">${t('Cite','引用')} ↘</a></div>
      <h2>${t('From a written request to a finished shot','从任务描述到成片')}</h2>
      <p>${t('A coding agent plans the action and camera movement in a scene program. A video generator follows the rendered animation. We evaluate 12 coding agent configurations and 10 video generators across six task families, checking what happens in the program, what the camera shows and what survives in the video.',
      '编程智能体根据任务描述和首帧编写程序，安排动作和运镜。视频生成器以程序渲染的动画为引导，生成最终视频。我们在六类任务中评测了 12 种编程智能体配置和 10 个视频生成器，分别检查程序执行、镜头可见性和成片表现。')}</p>
      <div class="study-charts"><article>
      <small>${t('49 settings　/　6 generators','49 个设置　/　6 个生成器')}</small>
      <h3>${t('How much does a guide help?','加入白模引导，任务分提高多少？')}</h3>
      <p>${t('Agent guides raise mean Task by <b>25.17 points</b> out of 100, about 68% of the gain with reference guides.','智能体白模引导让平均任务分提高 <b>25.17 分</b>（满分 100），约为参考白模引导增益的 68%。')}</p>
      <div class="study-bars">${bars([[t('Direct','直接生成'),'46.62'],[t('Agent guide','智能体白模'),'71.79'],[t('Reference guide','参考白模'),'83.6']],1)}</div>
      <a href="#gain">${t('Compare all six generators','查看六个生成器的得分')} ↘</a></article>
      <article id="guideComparison"><small>${t('39 matched scenes　/　10 generators','39 个共同场景　/　10 个生成器')}</small>
      <h3>${t('Does the same generator always win?','换一个智能体，第一名还一样吗？')}</h3>
      <p>${t('SolarRenderer leads with reference guides. It keeps the highest mean Task with <b>2 of 9 agents</b>. Compare the top three below.','使用参考白模时，SolarRenderer 均分最高。换成九个智能体的白模后，它只在 <b>2 组</b>中保持第一。下图显示前三名。')}</p>
      <label>${t('Guide source','引导来源')} <select id="guideSource">${guides.map(([name],i)=>`<option value="${i}" ${i===selectedGuide?'selected':''}>${name}</option>`).join('')}</select></label>
      <div id="guideRanking" aria-live="polite"></div>
      </article>
      <details id="allPairs" ${expanded ? 'open' : ''}>
        <summary>${t('View all 90 pairings','查看全部 90 种组合')}</summary>
        <p>${t('Mean Task across 39 shared scenes with untextured agent guides. Bold marks the highest score in each column.','使用智能体白模引导，在 39 个共同场景上计算平均任务分。每列的最高分以粗体标出。')}</p>
        <div tabindex="0" role="region" aria-label="${t('Mean Task for nine agents and ten generators','九个智能体与十个生成器的平均任务分')}">
          <table><thead><tr><th scope="col">${generator()}</th>${data.pairings.map(([agent]) => `<th scope="col">${agent}</th>`).join('')}</tr></thead>
          <tbody>${models.map((name,i)=>`<tr><th scope="row">${name}</th>${data.pairings.map(([, ...row])=>`<td>${+row[i] === Math.max(...row) ? `<b>${row[i]}</b>` : row[i]}</td>`).join('')}</tr>`).join('')}</tbody></table>
        </div>
      </details></div>`;
    const select=host.querySelector('select');
    const matrix=host.querySelector('#allPairs');
    function revealColumn() {
      if (!matrix.open) return;
      const pane=matrix.querySelector('div');
      const cell=matrix.querySelector('thead .selected-source');
      if (!cell) { pane.scrollLeft=0; return; }
      const frozen=matrix.querySelector('thead th').offsetWidth;
      pane.scrollLeft=Math.max(0,cell.offsetLeft-(pane.clientWidth+frozen-cell.offsetWidth)/2);
    }
    matrix.addEventListener('toggle',revealColumn);
    select.onchange=()=>{
      selectedGuide=Number(select.value);
      host.querySelectorAll('#allPairs tr').forEach(tr => {
        [...tr.cells].forEach((cell,i) => cell.classList.toggle('selected-source', i > 0 && i === selectedGuide));
      });
      revealColumn();
      const values=guides[selectedGuide].slice(1);
      host.querySelector('#guideRanking').innerHTML=bars(models.map((name,i)=>[name,values[i]]).sort((a,b)=>b[1]-a[1]).slice(0,3),0);
    };
    select.onchange();
  }

  function gains() {
    const family = ['UE navigation','Local edits','Sports','Motion','Physics','Multi-object'];
    const cn = ['UE 导航与编辑','定时局部编辑','体育互动','运动与镜头','物理与支撑','多物体状态'];
    const rows = data.gains.map(([name,d,w,x,g,l,h],i)=>[i===6?t('Mean','六者均值'):name,d,w,x,`+${g} [${l}, ${h}]`]);
    return intro(t('All six generators support direct generation. Each receives guides from the same 421 programs across 49 settings. The comparison includes changes in prompting and conditioning.',
      '六个生成器都支持直接生成。引导来自同一批 421 个程序，覆盖 49 个设置。直生与引导生成的提示词和输入条件也有变化。')) +
      `<div class="pr-summary"><div><strong>+25.17</strong><span>${t('Mean Task · six generators','六个生成器平均任务分')}<br>${direct()} 46.62 → ${white()} 71.79</span></div><p>95% CI [21.46, 28.80]</p></div>` +
      table([generator(),direct(),white(),tex(),t('Untextured − direct [95% CI]','白模 − 直生 [95% 置信区间]')],rows) +
      note(t('Differences use unrounded scores. Texture adds 0.45 points on average (95% CI −0.78 to 1.69).','分差按未舍入的分数计算。贴图相对白模平均提高 0.45 分，95% 置信区间为 −0.78 至 1.69。'),paper(8),'<a class="pr-paper" href="assets/paper/CW-Bench-gains.csv" download>CSV ↓</a>') +
      details('families',t('Mean gain over direct generation by family','各类任务相对直生的平均增益'),
        table([t('Family','任务类别'),white(),tex()],family.map((name,i)=>[t(name,cn[i]),...data.families.at(-1).slice(1+2*i,3+2*i)]))+note(t('Six-generator mean','六个生成器的均值'),paper(17))) +
      details('primary',t('How often do all primary events pass?','所有主要事件都通过的视频占多少？'),
        intro(t('Across 36 settings, the share rises from 7.41% with direct generation to 32.55% with untextured agent guides and 45.37% with untextured reference guides.','在 36 个设置中，直生视频的全部主要事件通过率为 7.41%，使用智能体白模后为 32.55%，使用参考白模后为 45.37%。'))+paper(68));
  }

  function sources() {
    const {sourceArm} = state;
    const ordered = [...data.sources['49']].sort((a,b) => b.task[sourceArm][4] - a.task[sourceArm][4]);
    return intro(t('Nine agents supplied 421 programs with complete results for both guide types and all four commercial generators, yielding 3,368 videos.',
      '九个智能体提供的 421 个程序同时具备两种引导和四个商业生成器的完整结果，共得到 3,368 部成片。')) +
      `<div class="pr-controls"><span class="pr-caption">${scopes()[49]}</span>${group('sourceArm',t('Guide','引导'),arms())}</div>` +
      table([source(),'Kling','Seedance','Wan','MiniMax H3',t('Mean','均值')],
        ordered.map(r => [r.name, ...r.task[sourceArm]])) +
      note(t('Rows rank agents by mean video Task over 42–49 settings per agent. The study uses the original programs that supplied the guides.',
        '按成片任务均分从高到低排列，各智能体覆盖 42 至 49 个设置。统计沿用实际提供引导的原始程序。'), paper(19), paper(20), csv('sources',t('Nine sources','九个来源')));
  }

  function methods() {
    const {panel, order} = state;
    const tabs = {
      task: t('Task', '任务分'), quality: t('Visual quality', '视觉质量'),
      fidelity: t('Fidelity & overall', '忠实度与综合分'), clock: t('Event timing', '事件时序'),
      matched: t('Guide source · 39 scenes', '更换引导来源 · 39 个场景')
    };
    const labels = {
      task: [direct(), t('Author textured','作者贴图'), t('Author white','作者白模'), '95% CI'],
      quality: ['MUSIQ', t('DOVER++ tech.', 'DOVER++ 技术'), t('DOVER++ aesthetic','DOVER++ 美感'),
        'BRISQUE', t('Blur','模糊'), t('Residual','运动残差'), 'Q', '95% CI'],
      fidelity: [t('Content','内容'), t('Timing','时序'), 'F', t('Overall','综合分'), '95% CI'],
      clock: [t('Early','提前'), t('Sync','同步'), t('Late','滞后'), t('Absent','缺失'), t('Unclear','未决'), t('Timing','时序分')],
      matched: [t('Author white','作者白模'), t('Agent white','智能体白模'), t('Agent textured','智能体贴图'),
        t('Author − agent, white [95% CI]', '作者 − 智能体（白模）[95% CI]'),
        t('Agent texture − white [95% CI]', '智能体贴图 − 白模 [95% CI]')]
    };
    const headlines = {
      task: t('With a fixed author white guide for each setting, SolarRenderer leads Kling v4 by 0.98 Task points. The paired 95% interval [−0.95, 3.05] leaves their order uncertain.',
        '每个设置固定一份作者白模引导。SolarRenderer 的任务分比 Kling v4 高 0.98 分，配对 95% 置信区间为 [−0.95, 3.05]，尚不能确定二者的先后。'),
      quality: t('LynnReal-Omni ranks first for visual quality and seventh for Task. Seedance 2.5 ranks last for visual quality and third for Task.',
        'LynnReal-Omni 的视觉质量排第一，任务分排第七。Seedance 2.5 的视觉质量排最后，任务分排第三。'),
      fidelity: t('Overall weights Task at 70%, guide fidelity F at 20% and visual quality Q at 10%. The same ten generators rank in the same order on Task and Overall.',
        '综合分由任务分 70%、引导忠实度 F 20% 和视觉质量 Q 10% 加权得到。十个生成器在任务分和综合分上的排序一致。'),
      clock: t('Of 222 candidate transitions, 176 can be timed in the author white guides. MiniMax H3 matches 39 within tolerance. Ten unclear timings receive half credit, giving it 25.0 points.',
        '作者白模引导的 222 个候选转变中有 176 个可以定位。MiniMax H3 有 39 个落入容差范围，另有 10 个未决项计半分，时序分为 25.0。'),
      matched: t('On the same 39 scenes, switching from author to agent white guides lowers Task for all ten generators. Kling trails SolarRenderer by 1.00 point with author guides and leads by 12.34 with agent guides.',
        '同一组 39 个场景里，白模引导由作者换成智能体后，十个生成器的任务分均下降。Kling 原本落后 SolarRenderer 1.00 分，换源后领先 12.34 分。')
    };
    const notes = {
      task: t('The interval is for white-guide Task across 49 settings. Kling receives resized guides in 16. Seedance and Wan each have 48 textured settings. N/A marks unavailable direct baselines. Direct uses initial readings.',
        '区间对应 49 个设置的白模任务分。其中 16 个设置为 Kling 调整了引导分辨率。Seedance 和 Wan 各有 48 个贴图设置。N/A 表示没有适用的直生基线，直生分采用最初读数。'),
      quality: t('Q combines MUSIQ-SPAQ (40%), DOVER++ technical and aesthetic scores (20% each) and three technical measurements (20% together). The last five inputs are mapped to the MUSIQ scale using 490 original videos. Higher scores are better. These weights have no human calibration.',
        'MUSIQ-SPAQ 占 40%，DOVER++ 技术和美感各占 20%，其余三项技术指标合占 20%。基于 490 部原始成片，将后五项转换到 MUSIQ 量尺，均为越高越好。权重未经真人偏好校准。'),
      fidelity: t('F averages pooled content and timing scores. Each unresolved check receives half credit. The interval is for Overall. From unrounded scores, SolarRenderer leads Kling by 0.98 points [−0.55, 2.56].',
        'F 是汇总后内容分与时序分的均值，未决项计半分。区间对应综合分。按未四舍五入的原始得分计算，SolarRenderer 比 Kling 高 0.98 分 [−0.55, 2.56]。'),
      clock: t('Sync allows ±1/12 s. Timing = 100 × (sync + ½ unclear) / 176. An early, late or missing event earns zero. This denominator includes every event timed in the guide.',
        '同步容差为 ±1/12 秒。时序分 = 100 ×（同步数 + 未决数的一半）/ 176。提前、滞后或缺失计零分，分母包含所有在引导中定位到的事件。'),
      matched: t('Each scene gives all nine agents equal weight. Columns show pointwise intervals. The Kling–SolarRenderer gap shifts by +13.34 points [4.98, 21.70] after adjustment for 45 pairs. The author-guide ordering remains uncertain. Conditions include native input processing.',
        '每个场景内九个智能体等权，表内为逐项区间。对 45 对生成器同时校正后，Kling 相对 SolarRenderer 的分差变化为 +13.34 分 [4.98, 21.70]。作者引导下的排序仍不确定。比较包含各系统自己的输入处理。')
    };
    const citations = {
      task:[paper(5),paper(27)], quality:[paper(5),paper(31)],
      fidelity:[paper(5),paper(26)], clock:[paper(26)],
      matched:[paper(10),paper(37)]
    };
    const metric = {task:2, quality:6, fidelity:3, clock:5, matched:1}[panel];
    const sorting = {task:t('White Task ↓','白模任务分 ↓'), quality:'Q ↓', fidelity:t('Overall ↓','综合分 ↓'),
      clock:t('Timing ↓','时序分 ↓'), matched:t('Agent white ↓','智能体白模 ↓')};
    const ranked = order === 'overall';
    const values = data.methods.map(r => [r.name, ...(panel === 'clock' ? [...r.clock, r.fidelity[1]] : r[panel])]);
    if (ranked) values.sort((a,b) => b[metric+1] - a[metric+1]);
    const content = panel === 'fidelity' ? details('content',
      t('How many content checks were resolved?', '内容检查有多少项得到明确判断？'),
      table([generator(),t('Pass','通过'),t('Fail','失败'),t('Unclear','未决'),t('Content','内容分')],
        data.methods.map(r => [r.name, ...r.content, r.fidelity[0]])) +
      note(t('Each generator starts with 246 checks. Inapplicable checks are excluded. A pass requires both the right objects or relations and the right order or direction.',
        '每个生成器从 246 项检查中排除不适用项。对象或关系、顺序或方向均符合引导，才算内容通过。'),paper(26))) : '';
    return intro(headlines[panel]) +
      `<div class="pr-controls">${group('panel',t('Video metrics','成片指标'),tabs)}
        ${group('order', t('Generator order','生成器排序'), {overall:sorting[panel], paper:t('Paper order','论文顺序')})}</div>
       <div class="pr-scope">${panel === 'matched' ?
        t('39 scenes · 9 agents × 2 renderings × 10 generators · 7,020 conditions, 7,008 distinct videos',
          '39 个场景 · 9 个智能体 × 2 种渲染 × 10 个生成器 · 7,020 个条件，7,008 部不同成片') :
        t('49 settings · 4 commercial and 6 academic systems · 490 author white videos',
          '49 个设置 · 4 个商业系统、6 个学术系统 · 490 部作者白模引导成片')}</div>
       <div class="pr-method-${panel}">${table([generator(), ...labels[panel]], values.map(([name,...cells]) =>
        [name,...cells.map((c,i) => i === metric ? `<strong>${c}</strong>` : formatCI(c))]))}</div>` +
      note(notes[panel], ...citations[panel], csv('generators',t('Generator scores','生成器得分'))) + content;
  }

  function errors() {
    const switcher = `<div class="pr-controls">${group('edits',t('Edit study','干预实验'),[
      t('Four commercial generators','四个商业生成器'), t('Lynn · three seeds','Lynn · 三个种子')
    ])}</div>`;
    if (state.edits === '1') {
      const rows = data.edits.seeds.map(([seed, n, control, edit, diff, ci]) =>
        [seed === 'All seeds' ? t('All seeds','全部种子') : seed, control.split('/')[1]+'/'+n,
          edit.split('/')[1]+'/'+n, diff, formatCI(ci)]);
      return intro(t('We repeat the ten edits on LynnReal-Omni. The two videos in each pair use the same seed, text and opening. A blinded GPT-6.3 Astra reader detects the target error in five controls and 22 edited-input videos.',
        '在 LynnReal-Omni 上重复十项干预，每对视频使用相同种子、文字和首帧。GPT-6.3 Astra 在盲评中发现，5 部对照片和 22 部干预片出现了指定错误。')) + switcher +
        table([t('Seed','随机种子'), t('Control','对照'), t('Edited','干预'), t('Change (pp)','变化（百分点）'), '95% CI'], rows) +
        note(t('Four pairs show the error in both videos. In one pair it appears only in the control. The intervals resample settings with all seeds kept together. This replication uses a separate protocol.',
          '4 对视频在两种条件下都出现指定错误，另有 1 对只在对照中出现。区间按设置重采样，同一设置的三个种子始终放在一起。此复现实验采用独立判读流程。'),paper(49),paper(50));
    }
    const changes = [
      '盘子回位前，瓶子与蜡烛先复位','椅子移开后，门仍停在第一次停下的位置','购物车还停在通道内，闸门已经关闭','落叶延迟一秒恢复下落',
      '左侧楼宇跳过规定的停顿直接亮灯','第二次刷卡亮黄灯而非绿灯','第一次拉动就把上层抽屉完全拉开','切断电源后扇叶反转',
      '糕点还没变，咖啡就消失','下方柜门先于上方柜门打开'
    ];
    const verdicts = {X:t('Specified error','指定错误'), R:t('Requested event','符合要求'), O:t('Other outcome','其他结果')};
    const outcomes = data.edits.items.map(([,desc,...out],i) => [t(desc,changes[i]),...out.map(code =>
      `<span class="pr-verdict pr-${code}" aria-label="${verdicts[code]}" title="${verdicts[code]}">${code}</span>`)]);
    const totals = Object.keys(verdicts).map(code => data.edits.items.reduce((sum,row) =>
      sum + row.slice(2).filter(x => x === code).length,0));
    const byGenerator = [2,3,4,5].map(i => data.edits.items.filter(row => row[i] === 'X').length + '/10');
    return intro(t('We change one event in each of ten author programs, keeping the text and opening image fixed. A blinded automated reader finds the specified error in 31 of 40 videos with edited guides and none of the 40 controls.',
      '在十个作者程序中各改动一个事件，文字与首帧不变。自动评测器在盲评中发现，40 部干预片里有 31 部出现指定错误，40 部对照片里没有一部出现。')) + switcher +
      `<div class="pr-pair">
        <div class="pr-stat"><strong>${totals[0]}<small> / 40</small></strong><p>${t('Increase of 77.5 percentage points. The paired 95% interval is [57.5, 92.5].',
          '指定错误率增加 77.5 个百分点，配对 95% 置信区间为 [57.5, 92.5]。')}</p></div>
        <div class="pr-trace"><div class="pr-stack" aria-hidden="true">${totals.map(n => `<i style="flex:${n}"></i>`).join('')}</div>
         <div class="pr-legend">${Object.entries(verdicts).map(([code,label],i) =>
           `<span><i></i><strong>${totals[i]}</strong>${code} · ${label}</span>`).join('')}</div>
        </div>
      </div>` +
      note(t('All controls show the requested event. The reader judges one target per clip. These ten selected edits do not measure how often guide errors occur in ordinary use.',
        '所有对照片都呈现了要求的目标事件。每段视频仅判读一个目标，这十项特选干预无法估计日常生成中引导错误的发生率。'),paper(12),paper(46)) +
      details('edits', t('Which edits did each generator follow?', '各生成器复现了哪些错误？'),
        `<div class="pr-edit-table">${table([t('Guide change','引导中的改动'),'Kling','Seedance','Wan','MiniMax H3'],
          [...outcomes,[t('Specified errors','指定错误数'),...byGenerator]])}</div>` +
        note(t('The first six rows target primary requirements and the last four target calibration items. A requested outcome can reflect the text alone.',
          '前六行对应主要要求，后四行对应校准项。符合要求的结果也可能来自单独遵循文字指令。'),paper(12)));
  }

  function human() {
    return intro(t('Seven external evaluators labeled the target event in 80 videos. In a separate study, five evaluators applied the full Task rubric to 60 videos across all six families.',
      '7 名外部评审标注了 80 部视频中的目标事件。另一项研究由 5 名评审按完整任务判据评价 60 部视频，覆盖全部六类任务。')) +
      table([t('Comparison','比较内容'),t('Agreement','一致率'),t('Count','一致数量')],[
        [t('Majority event label vs. automated label','事件多数票与自动标注'),'90.0%','72 / 80'],
        [t('Task items including unresolved','任务判据，含未决项'),'79.5%','334 / 420'],
        [t('Task items resolved by both','双方均有明确判定的任务判据'),'86.6%','322 / 372']
      ]) + note(t('Video Task scores have an ICC of 0.82 and a mean absolute difference of 8.4 points out of 100. Disagreements concentrate on timing and camera motion.',
      '视频任务分的组内相关系数为 0.82，平均绝对差为 8.4 分（满分 100）。分歧主要集中在事件时序和相机运动。'),paper(13));
  }

  const sections = [
    ['coding', coding, 'Construction','程序构建', 'What did each agent build?', '智能体构建的场景得分如何？'],
    ['gain', gains, 'Guide gains','引导增益', 'How much does a guide help?', '引导能提高多少成片任务分？'],
    ['recovery', sources, 'Nine sources','九个来源', 'What changes with the coding agent?', '换一个编程智能体，成片有何变化？'],
    ['generators', methods, 'Ten generators','十个生成器', 'How does guide choice change the comparison?', '引导来源怎样影响生成器比较？'],
    ['calibration', errors, 'Edited guides','受控干预', 'Will the film reproduce a planted error?', '改错一个事件，成片会跟着错吗？'],
    ['human', human, 'Human evaluation','人工评测','How closely do automated judgments match human ratings?', '自动评分与人工评审有多一致？']
  ];

  function redraw(el, markup) {
    const expanded = new Set([...el.querySelectorAll('details[open]')].map(d => d.dataset.prId));
    el.innerHTML = markup;
    el.querySelectorAll('details').forEach(d => d.open = expanded.has(d.dataset.prId));
  }

  window.renderPaperResults = lang => {
    const host = document.getElementById('paperResults');
    zh = lang === 'zh';
    renderSummary();
    redraw(host, `<div class="section-head"><p class="kicker" data-num="07"><span>${t('Results','实验结果')}</span></p>
      <div class="head-grid"><h2 class="display">${t('From programs to <em>films.</em>','从程序到<em>成片</em>')}</h2>
      <p class="lede">${t('The construction study covers 12 configurations. The downstream comparison follows nine agents. Explore how each stage changes the result.',
        '构建实验覆盖 12 个配置，下游成片实验追踪九个编程智能体。逐段查看每个环节如何影响结果。')}</p></div></div>
      <div class="result-links">${sections.map(([id,,en,cn],i) => `<a href="#${id}"><i>0${i+1}</i>${t(en,cn)}</a>`).join('')}</div>
      ${sections.map(([id,render,,,title,cn],i) => `<article id="${id}" class="result-block">
        <div class="block-head"><p class="block-no">07.${i+1}</p><h3>${t(title,cn)}</h3></div>
        <div class="pr-body">${render()}</div></article>`).join('')}`);
    host.onclick = event => {
      const button = event.target.closest('button[data-pr]');
      if (!button) return;
      const {pr, value} = button.dataset;
      if (state[pr] === value) return;
      state[pr] = value;
      const body = button.closest('.pr-body');
      const render = sections.find(s => s[0] === body.parentElement.id)[1];
      redraw(body, render());
      body.querySelector(`[data-pr="${pr}"][data-value="${value}"]`).focus({ preventScroll: true });
    };
  };
})();
