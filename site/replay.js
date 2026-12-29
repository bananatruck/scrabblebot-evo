// Replays match.json, one exported simulated match. See viewer/server.ts.
const letter = (i) => String.fromCharCode(65 + i);
const coins = (n) => `${n} ${n === 1 ? "coin" : "coins"}`;

export const auctionStarts = (match) => match.events.flatMap((e, i) => (e.type === "auction" ? [i] : []));

// One plain sentence for step i.
export function narrate(match, i) {
  const e = match.events[i];
  const name = (seat) => match.players[seat].name;
  switch (e.type) {
    case "deal":
      return "Six bots each get five hidden letters and 100 coins.";
    case "auction":
      return `The letter ${letter(e.letter)} is up for auction. ${e.bagLeft} letters stay in the bag.`;
    case "bids": {
      const bids = e.bids.flatMap((b, s) => (b === null ? [] : [[b, name(s)]])).sort((a, b) => b[0] - a[0]);
      return bids.length ? `Sealed bids open: ${bids.map(([b, n]) => `${n} ${b}`).join(", ")}.` : "Sealed bids open: nobody bid.";
    }
    case "result":
      return e.winner < 0
        ? `No bids, so ${letter(e.letter)} is thrown away.`
        : `${name(e.winner)} wins ${letter(e.letter)} and pays ${coins(e.paid)}.`;
    case "word":
      return `${name(e.seat)} spells ${e.word} for ${e.reward} points and ${coins(e.reward)}.`;
    case "end": {
      const winners = e.places.flatMap((p, s) => (p === 1 ? [name(s)] : []));
      return `The bag is empty. ${winners.join(" and ")} finishes first with ${Math.max(...e.scores)} points.`;
    }
  }
}

const KIND = { evo: "this project's bot", top: "model of a real bot", sim: "server filler bot" };

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function start(root) {
  const res = await fetch("match.json");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const match = await res.json();
  const $ = (id) => root.querySelector(`#${id}`);
  const starts = auctionStarts(match);
  const last = match.events.length - 1;
  const speed = $("speed");
  const scrub = $("scrub");
  const line = $("line");
  const play = $("play");
  let at = 0;
  let timer = 0;

  const seats = match.players.map((p, s) => {
    const li = el("li", p.kind === "evo" ? "seat ours" : "seat");
    const head = el("div", "who");
    head.append(el("strong", "", p.name), el("span", "kind", KIND[p.kind] ?? p.detail));
    const bid = el("span", "bid");
    const nums = el("p", "nums");
    const points = el("b");
    const purse = el("b");
    nums.append(points, " points ", purse, " coins");
    const rack = el("ul", "rack");
    li.append(head, bid, nums, rack);
    $("seats").append(li);
    return { li, bid, points, purse, rack };
  });

  function render() {
    const e = match.events[at];
    // The auction this step belongs to, and the bids once they are open.
    let round = 0;
    while (round < starts.length && starts[round] <= at) round++;
    const open = match.events[starts[round - 1]];
    let bids = null;
    for (let i = at; open && i >= starts[round - 1]; i--) if (match.events[i].type === "bids") bids = match.events[i].bids;
    let won = null;
    for (let i = at; open && i >= starts[round - 1]; i--) if (match.events[i].type === "result") won = match.events[i];

    $("round").textContent = e.type === "end" ? "Match over" : open ? `Auction ${round} of ${starts.length}` : "The deal";
    $("lot").textContent = open && e.type !== "end" ? letter(open.letter) : "?";
    line.textContent = narrate(match, at);
    seats.forEach((seat, s) => {
      const st = e.state;
      seat.points.textContent = st.scores[s];
      seat.purse.textContent = st.balances[s];
      const spelled = e.type === "word" && e.seat === s;
      const winner = e.type === "result" && e.winner === s;
      seat.li.classList.toggle("acting", spelled || winner);
      seat.bid.textContent = won?.winner === s ? `won, paid ${won.paid}` : !bids ? "" : bids[s] === null ? "no bid" : `bid ${bids[s]}`;
      const tiles = [...st.racks[s]].map((c) => el("li", "", c));
      if (spelled) tiles.unshift(el("li", "word", e.word));
      seat.rack.replaceChildren(...tiles);
      seat.rack.setAttribute("aria-label", `letters held: ${[...st.racks[s]].join(" ") || "none"}`);
    });
    scrub.value = at;
    scrub.setAttribute("aria-valuetext", `${$("round").textContent}, step ${at + 1} of ${last + 1}`);
  }

  function pause() {
    clearTimeout(timer);
    timer = 0;
    play.textContent = at === last ? "Play again" : "Play";
    line.setAttribute("aria-live", "polite");
  }
  function go(i) {
    at = Math.min(last, Math.max(0, i));
    render();
  }
  function tick() {
    go(at + 1);
    if (at === last) return pause();
    timer = setTimeout(tick, 1000 / Number(speed.value));
  }
  function toggle() {
    if (timer) return pause();
    if (at === last) go(0);
    play.textContent = "Pause";
    // Reading every step aloud during playback would never keep up.
    line.setAttribute("aria-live", "off");
    timer = setTimeout(tick, 300);
  }
  const jump = (i) => {
    pause();
    go(i);
    pause();
  };

  scrub.max = last;
  scrub.addEventListener("input", () => jump(Number(scrub.value)));
  play.addEventListener("click", toggle);
  $("back").addEventListener("click", () => jump(at - 1));
  $("step").addEventListener("click", () => jump(at + 1));
  $("prev").addEventListener("click", () => jump(starts.findLast((s) => s < at) ?? 0));
  $("next").addEventListener("click", () => jump(starts.find((s) => s > at) ?? last));

  root.classList.add("ready");
  // Open on the first sealed bids, so the table has something to show.
  go(2);
  pause();
}

if (typeof document !== "undefined") {
  const root = document.getElementById("player");
  start(root).catch(() => {
    root.querySelector("#failed").hidden = false;
  });
}
