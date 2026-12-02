(() => {
  'use strict';

  window.RPdrawHero = function drawHero() {
    const canvas = document.getElementById('hero-art');
    if (!canvas) return;
    const {width, height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);

    // Keep the perspective fixed, and let the drawing's margins absorb width changes.
    const scale = Math.min(width / 450, height / 150);
    ctx.setTransform(pixelRatio * scale, 0, 0, pixelRatio * scale,
      pixelRatio * (width - 520 * scale) / 2, pixelRatio * (height - 150 * scale) / 2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const light = document.documentElement.dataset.theme === 'light';
    const copper = light ? '#aa552c' : '#f19b69';
    const gold = light ? '#9f522d' : '#ffc496';
    const trace = light ? '#ae7257' : '#a8785d';
    const ink = light ? '#8a9395' : '#777d82';
    const dotFill = light ? '#f6f7f7' : '#1b1c1e';
    function path(points, close = false) {
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
      if (close) ctx.closePath();
    }
    function line(points, color, weight = 1, dash = []) {
      path(points);
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    function face(points, fill, edge, weight = 1) {
      path(points, true);
      ctx.fillStyle = fill;
      ctx.fill();
      if (edge) {
        ctx.strokeStyle = edge;
        ctx.lineWidth = weight;
        ctx.stroke();
      }
    }
    function port(x, y, size, color, solid = false) {
      ctx.beginPath();
      ctx.ellipse(x, y, size, size * 0.62, 0, 0, Math.PI * 2);
      ctx.fillStyle = solid ? color : dotFill;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }

    // Orthogonal traces and landing pads sit on the same projected ground plane.
    const grid = ctx.createRadialGradient(280, 80, 12, 280, 80, 218);
    grid.addColorStop(0, light ? 'rgba(97,110,116,.25)' : 'rgba(150,159,165,.20)');
    grid.addColorStop(0.66, light ? 'rgba(97,110,116,.12)' : 'rgba(150,159,165,.10)');
    grid.addColorStop(1, 'rgba(130,138,144,0)');
    for (let x = -360; x < 780; x += 27) {
      line([[x,-25],[x+448,170]],grid,0.55);
      line([[x,-25],[x-448,170]],grid,0.55);
    }
    const routes = [
      [[205,79],[168,63],[140,75],[113,63],[83,76]],
      [[210,89],[174,73],[138,89],[113,79],[62,101]],
      [[205,101],[174,88],[145,101],[124,92],[102,102]],
      [[198,52],[163,37],[139,48],[108,35]],
      [[329,86],[356,98],[395,81],[425,94],[464,77]],
      [[338,93],[356,101],[375,101],[403,89],[431,101],[479,80]],
      [[335,58],[359,47],[389,60],[429,43],[454,54]],
      [[336,49],[356,40],[388,54],[430,36]],
      [[314,110],[338,121],[374,105],[398,116]]
    ];
    routes.forEach((points,i) => {
      const accent = i === 0 || i === 4 || i === 7;
      const color = accent ? trace : ink;
      ctx.globalAlpha = accent ? 0.75 : 0.51;
      line(points,color,accent ? 0.95 : 0.8,i % 3 === 1 ? [3,3] : []);
      const [x,y] = points[points.length-1];
      port(x,y,accent ? 2.5 : 1.9,color);
    });
    ctx.globalAlpha = 0.43;
    for (const [x,y] of [[74,52],[155,119],[193,26],[342,18],[454,110],[485,49]]) {
      line([[x-2.5,y],[x+2.5,y]],ink,0.7);
      line([[x,y-2.5],[x,y+2.5]],ink,0.7);
    }

    const corners = [[0,0],[95,0],[111,15],[111,78],[0,78]];
    function plane(x,y,lift = 0) {
      return [261 + 0.89*x - 0.94*y, 13 + 0.39*x + 0.41*y + lift];
    }
    function sheetLine(points, lift, color, weight, dash) {
      line(points.map(([x,y])=>plane(x,y,lift)),color,weight,dash);
    }
    const ghost = corners.map(([x,y])=>plane(x,y,42));
    ctx.globalAlpha = 0.65;
    line([...ghost,ghost[0]],trace,0.9,[2,4]);
    ctx.globalAlpha = 1;
    for (const [x,y] of [[0,0],[111,15],[111,78],[0,78]]) {
      line([plane(x,y,-4),plane(x,y,41)],ink,0.65,[1.5,3]);
    }

    const layers = light ? [
      ['#eceae6','#ddd9d2','#e2dfd9','#a39789'],
      ['#f0d9cb','#d9b59e','#e7c5b1','#b27855'],
      ['#ececea','#d0d3d3','#dce0df','#8f9898'],
      ['#f7e7da','#dfbfa8','#eccdb8',copper]
    ] : [
      ['#292b2d','#1c1d1f','#302e2c','#66635f'],
      ['#403129','#28201c','#50392c','#a17758'],
      ['#363739','#242527','#3f3e3d','#82817c'],
      ['#46352b','#2c241f','#654732',copper]
    ];
    layers.forEach(([surface,right,left,edge],index) => {
      const lift = (3-index) * 9.1;
      const depth = 2.8;
      const top = corners.map(([x,y])=>plane(x,y,lift));
      const lower = corners.map(([x,y])=>plane(x,y,lift+depth));
      // The clipped corner and the two front facings give each sheet a rim.
      for (const [a,b,tone] of [[1,2,right],[2,3,right],[3,4,left]]) {
        face([top[a],top[b],lower[b],lower[a]],tone,edge,0.65);
      }
      const wash = ctx.createLinearGradient(...top[4],...top[1]);
      wash.addColorStop(0, surface);
      wash.addColorStop(1, index===3 ? (light ? '#f7efea' : '#2d2c2c') : surface);
      face(top,wash,edge,index===3 ? 1.35 : 0.95);
      if (index < 3) {
        ctx.globalAlpha = 0.76;
        sheetLine([[4,72],[32,72]],lift,edge,0.7);
        sheetLine([[78,74],[100,74]],lift,edge,0.7);
        for (let i=0;i<4;i++) sheetLine([[94+i*3,68],[94+i*3,71]],lift,edge,0.7);
        ctx.globalAlpha = 1;
      }
    });

    // The top page contains a small toolbar, a drawn code glyph and indented rows.
    sheetLine([[6,17],[103,17]],0,trace,0.8);
    [[11,9],[17,9],[23,9]].forEach(([x,y]) => {
      const [px,py]=plane(x,y);
      port(px,py,1.45,copper,true);
    });
    sheetLine([[93,4],[93,14],[104,14]],0,trace,0.7);
    sheetLine([[28,29],[15,40],[28,49]],0,gold,2.2);
    sheetLine([[40,26],[33,52]],0,gold,2.2);
    sheetLine([[47,30],[58,39],[46,49]],0,gold,2.2);
    const rows = [[70,28,26],[74,34,18],[74,40,23],[70,46,13],[77,52,18]];
    rows.forEach(([x,y,length],i) => sheetLine([[x,y],[x+length,y]],0,i%2===0 ? copper : trace,1.05));
    sheetLine([[9,61],[102,61]],0,trace,0.65);
    for(let i=0;i<10;i++) sheetLine([[11+i*2.9,67],[12+i*2.9,71]],0,trace,0.72);
    sheetLine([[83,69],[101,69]],0,copper,1.1);
  };
})();
