const API = "https://dadosabertos.camara.leg.br/api/v2";
const CORES = ["#0b6e4f","#e07a1f","#2b6cb0","#b83280","#718096","#d69e2e","#38a169","#805ad5","#c53030","#00a3c4"];
const moeda = v => v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});

const el = id => document.getElementById(id);
const listaEl = el("deputados"), buscaEl = el("busca"), ufEl = el("uf"), contagemEl = el("contagem");
const painel = el("painel"), vazio = el("vazio"), statusEl = el("status"), anoEl = el("ano");
const canvas = el("grafico"), ctx = canvas.getContext("2d");

let deputados = [], selecionado = null, requisicao = 0;

async function pegarJSON(url){
  const r = await fetch(url, {headers:{Accept:"application/json"}});
  if(!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function carregarDeputados(){
  contagemEl.textContent = "Carregando deputados...";
  try{
    const j = await pegarJSON(`${API}/deputados?itens=100&ordem=ASC&ordenarPor=nome`);
    let dados = j.dados;
    const prox = (j.links || []).find(l => l.rel === "next");
    if(prox){
      const j2 = await pegarJSON(prox.href);
      dados = dados.concat(j2.dados);
      let p = (j2.links || []).find(l => l.rel === "next");
      while(p){
        const j3 = await pegarJSON(p.href);
        dados = dados.concat(j3.dados);
        p = (j3.links || []).find(l => l.rel === "next");
      }
    }
    deputados = dados;
    [...new Set(deputados.map(d => d.siglaUf))].sort().forEach(uf => {
      const o = document.createElement("option"); o.value = o.textContent = uf; ufEl.appendChild(o);
    });
    renderLista();
  }catch(e){
    contagemEl.textContent = "Não foi possível carregar os deputados agora. Recarregue a página.";
  }
}

function renderLista(){
  const termo = buscaEl.value.trim().toLowerCase(), uf = ufEl.value;
  const filtrados = deputados.filter(d =>
    d.nome.toLowerCase().includes(termo) && (!uf || d.siglaUf === uf));
  contagemEl.textContent = `${filtrados.length} deputado(s) encontrado(s)`;
  listaEl.innerHTML = "";
  filtrados.forEach(d => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "card" + (selecionado && selecionado.id === d.id ? " ativo" : "");
    b.innerHTML = `<img loading="lazy" src="${d.urlFoto}" alt="Foto de ${d.nome}"><div><strong>${d.nome}</strong><span>${d.siglaPartido} · ${d.siglaUf}</span></div>`;
    b.addEventListener("click", () => selecionar(d));
    li.appendChild(b); listaEl.appendChild(li);
  });
}

function selecionar(d){
  selecionado = d;
  vazio.hidden = true; painel.hidden = false;
  el("perfil-foto").src = d.urlFoto;
  el("perfil-foto").alt = "Foto de " + d.nome;
  el("perfil-nome").textContent = d.nome;
  el("perfil-info").textContent = `${d.siglaPartido} · ${d.siglaUf}`;
  renderLista();
  carregarGastos();
}

async function carregarGastos(){
  const minha = ++requisicao, d = selecionado, ano = anoEl.value;
  statusEl.textContent = "Consultando gastos...";
  el("total").textContent = ""; el("legenda").innerHTML = "";
  ctx.clearRect(0,0,canvas.width,canvas.height);
  try{
    let url = `${API}/deputados/${d.id}/despesas?ano=${ano}&itens=100&ordem=ASC&ordenarPor=ano`;
    const porTipo = {};
    let paginas = 0;
    while(url && paginas < 30){
      const j = await pegarJSON(url);
      if(minha !== requisicao) return;
      j.dados.forEach(x => { porTipo[x.tipoDespesa] = (porTipo[x.tipoDespesa] || 0) + x.valorLiquido; });
      const n = (j.links || []).find(l => l.rel === "next");
      url = n ? n.href : null; paginas++;
    }
    const itens = Object.entries(porTipo).map(([nome,valor]) => ({nome,valor}))
      .filter(i => i.valor > 0).sort((a,b) => b.valor - a.valor);
    if(!itens.length){ statusEl.textContent = `Sem gastos registrados em ${ano}.`; return; }
    statusEl.textContent = "";
    const total = itens.reduce((s,i) => s + i.valor, 0);
    el("total").textContent = `Total em ${ano}: ${moeda(total)}`;
    desenhar(itens, total);
  }catch(e){
    if(minha === requisicao) statusEl.textContent = "Erro ao consultar a API. Tente novamente.";
  }
}

function desenhar(itens, total){
  const top = itens.slice(0,8);
  const resto = itens.slice(8).reduce((s,i) => s + i.valor, 0);
  if(resto > 0) top.push({nome:"Outros", valor:resto});
  const cx = 160, cy = 160, r = 140, ri = 78;
  let ang = -Math.PI/2;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  top.forEach((i,k) => {
    const fatia = i.valor/total*Math.PI*2;
    ctx.beginPath(); ctx.moveTo(cx,cy); ctx.arc(cx,cy,r,ang,ang+fatia); ctx.closePath();
    ctx.fillStyle = CORES[k % CORES.length]; ctx.fill();
    ang += fatia;
  });
  ctx.beginPath(); ctx.arc(cx,cy,ri,0,Math.PI*2); ctx.fillStyle = "#fff"; ctx.fill();
  ctx.fillStyle = "#12263a"; ctx.textAlign = "center";
  ctx.font = "600 14px Segoe UI, Arial"; ctx.fillText("Gastos", cx, cy-4);
  ctx.font = "13px Segoe UI, Arial"; ctx.fillText(top.length + " categorias", cx, cy+16);
  // barras horizontais ao lado
  const bx = 330, maxW = 220, max = top[0].valor;
  ctx.textAlign = "left"; ctx.font = "12px Segoe UI, Arial";
  top.forEach((i,k) => {
    const y = 30 + k*32, w = Math.max(3, i.valor/max*maxW);
    ctx.fillStyle = CORES[k % CORES.length]; ctx.fillRect(bx, y, w, 16);
    ctx.fillStyle = "#12263a"; ctx.fillText(`${(i.valor/total*100).toFixed(1)}%`, bx, y-4);
  });
  el("legenda").innerHTML = top.map((i,k) =>
    `<li><span class="nome"><i style="background:${CORES[k % CORES.length]}"></i>${i.nome}</span><strong>${moeda(i.valor)}</strong></li>`).join("");
}

buscaEl.addEventListener("input", renderLista);
ufEl.addEventListener("change", renderLista);
anoEl.addEventListener("change", () => selecionado && carregarGastos());
carregarDeputados();
