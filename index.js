const {
    Client,
    GatewayIntentBits,
    SlashCommandBuilder,
    Routes,
    REST,
    PermissionsBitField
} = require('discord.js');

const fs = require('fs');

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages]
});

// ===== SAFE JSON =====
function loadJSON(path, fallback) {
    try {
        if (!fs.existsSync(path)) return fallback;
        const data = fs.readFileSync(path, "utf-8");
        if (!data.trim()) return fallback;
        return JSON.parse(data);
    } catch {
        return fallback;
    }
}

// ===== DB =====
let db = loadJSON("db.json", {});
const saveDB = () => fs.writeFileSync("db.json", JSON.stringify(db, null, 2));

// ===== HOSTS =====
let hosts = loadJSON("hosts.json", []);
const saveHosts = () => fs.writeFileSync("hosts.json", JSON.stringify(hosts, null, 2));
const isHost = (id) => hosts.includes(id);

// ===== SEASON =====
let seasonData = loadJSON("season.json", {
    currentSeason: 1,
    history: {}
});
const saveSeason = () => fs.writeFileSync("season.json", JSON.stringify(seasonData, null, 2));

// ===== LOG DE PARTIDAS =====
async function enviarLog(guild, mensagem) {
    try {
        // Procura o canal partidas-log
        let logChannel = guild.channels.cache.find(c => c.name === "partidas-log");

        // Se não existir, cria automaticamente só para admins
        if (!logChannel) {
            logChannel = await guild.channels.create({
                name: "partidas-log",
                type: 0, // GUILD_TEXT
                permissionOverwrites: [
                    {
                        id: guild.roles.everyone,
                        deny: [PermissionsBitField.Flags.ViewChannel]
                    },
                    {
                        id: guild.members.me.id,
                        allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages]
                    }
                ]
            });
            console.log("✅ Canal partidas-log criado!");
        }

        await logChannel.send(mensagem);
    } catch (err) {
        console.error("❌ Erro ao enviar log:", err);
    }
}

// ===== RANKS =====
const ranks = [
    { name: "Bronze I", points: 0 },
    { name: "Bronze II", points: 100 },
    { name: "Bronze III", points: 200 },
    { name: "Prata I", points: 300 },
    { name: "Prata II", points: 400 },
    { name: "Prata III", points: 500 },
    { name: "Ouro I", points: 650 },
    { name: "Ouro II", points: 800 },
    { name: "Ouro III", points: 950 },
    { name: "Ouro IV", points: 1100 },
    { name: "Platina I", points: 1300 },
    { name: "Platina II", points: 1600 },
    { name: "Platina III", points: 1900 },
    { name: "Platina IV", points: 2200 },
    { name: "Diamante I", points: 2500 },
    { name: "Diamante II", points: 2900 },
    { name: "Diamante III", points: 3300 },
    { name: "Diamante IV", points: 4000 },
    { name: "Mestre", points: 4700 }
];

function getRank(points) {
    for (let i = ranks.length - 1; i >= 0; i--) {
        if (points >= ranks[i].points) return ranks[i];
    }
    return ranks[0];
}

function getNextRank(points) {
    for (let i = 0; i < ranks.length; i++) {
        if (points < ranks[i].points) return ranks[i];
    }
    return null;
}

// ===== CALC =====
function calcularPontos({ booyah, kills, posicao, kd }) {
    kills = Math.max(0, Math.min(kills, 50));
    posicao = Math.max(1, Math.min(posicao, 50));

    let pontos = 0;

    if (posicao === 1) pontos += 25;
    else if (posicao <= 3) pontos += 15;
    else if (posicao <= 5) pontos += 10;
    else if (posicao <= 9) pontos += 5;
    else if (posicao === 10) pontos += 0;
    else if (posicao <= 20) pontos -= 10;
    else if (posicao <= 30) pontos -= 20;
    else pontos -= 30;

    pontos += kills * 4;
    if (booyah) pontos += 10;
    if (kd >= 3) pontos += 5;
    else if (kd >= 2) pontos += 3;

    return Math.floor(pontos);
}

// ===== HELPER: garantir dados do user =====
function ensureUser(id, username) {
    if (!db[id]) db[id] = { points: 0, kills: 0, booyah: 0, streak: 0, partidas: 0, historico: [], username: username || null };
    if (!db[id].historico) db[id].historico = [];
    if (!db[id].partidas) db[id].partidas = 0;
    if (username) db[id].username = username;
    return db[id];
}

// ===== COMANDOS =====
const commands = [
    new SlashCommandBuilder().setName("rank").setDescription("Ver rank"),
    new SlashCommandBuilder().setName("top").setDescription("Leaderboard de pontos"),
    new SlashCommandBuilder().setName("help").setDescription("Comandos"),
    new SlashCommandBuilder().setName("helppoints").setDescription("Sistema de pontos"),
    new SlashCommandBuilder().setName("season").setDescription("Ver season atual"),
    new SlashCommandBuilder().setName("resetseason").setDescription("Resetar season"),
    new SlashCommandBuilder().setName("mvp").setDescription("Jogador com mais kills no total"),
    new SlashCommandBuilder().setName("sorteio").setDescription("Sorteia um jogador do ranking"),
    new SlashCommandBuilder().setName("inforanked").setDescription("Ver todos os ranks e quantos pontos faltam para cada um"),

    new SlashCommandBuilder()
        .setName("profile")
        .setDescription("Ver perfil")
        .addUserOption(o => o.setName("user").setDescription("Jogador")),

    new SlashCommandBuilder()
        .setName("historico")
        .setDescription("Ver últimas partidas de um jogador")
        .addUserOption(o => o.setName("user").setDescription("Jogador")),

    new SlashCommandBuilder()
        .setName("partidas")
        .setDescription("Ver quantas partidas um jogador jogou")
        .addUserOption(o => o.setName("user").setDescription("Jogador")),

    new SlashCommandBuilder()
        .setName("booyahstreak")
        .setDescription("Ver streak atual de booyahs")
        .addUserOption(o => o.setName("user").setDescription("Jogador")),

    new SlashCommandBuilder()
        .setName("duelo")
        .setDescription("Comparar dois jogadores")
        .addUserOption(o => o.setName("user1").setDescription("Jogador 1").setRequired(true))
        .addUserOption(o => o.setName("user2").setDescription("Jogador 2").setRequired(true)),

    new SlashCommandBuilder()
        .setName("rankingkills")
        .setDescription("Top 10 jogadores por kills"),

    new SlashCommandBuilder()
        .setName("stats")
        .setDescription("Médias e estatísticas de um jogador")
        .addUserOption(o => o.setName("user").setDescription("Jogador")),

    new SlashCommandBuilder()
        .setName("comparar")
        .setDescription("Comparar suas stats com outro jogador")
        .addUserOption(o => o.setName("user").setDescription("Jogador").setRequired(true)),

    new SlashCommandBuilder()
        .setName("missao")
        .setDescription("Ver missões semanais e progresso"),

    new SlashCommandBuilder()
        .setName("previsao")
        .setDescription("Quantas partidas faltam para subir de rank")
        .addUserOption(o => o.setName("user").setDescription("Jogador")),

    new SlashCommandBuilder()
        .setName("calc")
        .setDescription("Calcular pontos")
        .addIntegerOption(o => o.setName("kills").setDescription("Kills").setRequired(true))
        .addIntegerOption(o => o.setName("posicao").setDescription("Posição").setRequired(true)),

    new SlashCommandBuilder()
        .setName("enviar")
        .setDescription("Registrar partida")
        .addUserOption(o => o.setName("user").setDescription("Jogador").setRequired(true))
        .addIntegerOption(o => o.setName("kills").setDescription("Kills").setRequired(true))
        .addIntegerOption(o => o.setName("posicao").setDescription("Posição").setRequired(true)),

    new SlashCommandBuilder()
        .setName("addhost")
        .setDescription("Adicionar host")
        .addUserOption(o => o.setName("user").setDescription("Usuário").setRequired(true)),

    new SlashCommandBuilder()
        .setName("removehost")
        .setDescription("Remover host")
        .addUserOption(o => o.setName("user").setDescription("Usuário").setRequired(true)),

    new SlashCommandBuilder()
        .setName("adicionarpontos")
        .setDescription("Adicionar pontos a um jogador (admin)")
        .addUserOption(o => o.setName("user").setDescription("Jogador").setRequired(true))
        .addIntegerOption(o => o.setName("quantidade").setDescription("Quantidade").setRequired(true)),

    new SlashCommandBuilder()
        .setName("removerpontos")
        .setDescription("Remover pontos de um jogador (admin)")
        .addUserOption(o => o.setName("user").setDescription("Jogador").setRequired(true))
        .addIntegerOption(o => o.setName("quantidade").setDescription("Quantidade").setRequired(true)),

    new SlashCommandBuilder()
        .setName("zerarjogador")
        .setDescription("Zerar um jogador específico (admin)")
        .addUserOption(o => o.setName("user").setDescription("Jogador").setRequired(true)),

].map(c => c.toJSON());

// ===== REGISTRO =====
const rest = new REST({ version: "10" }).setToken(TOKEN);

(async () => {
    try {
        await rest.put(
            Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
            { body: commands }
        );
        console.log("✅ Comandos registrados");
    } catch (err) {
        console.error("❌ Erro ao registrar comandos:", err);
    }
})();

// ===== READY =====
client.on("ready", () => {
    console.log(`🤖 Online como ${client.user.tag}`);
});

// ===== INTERACTIONS =====
client.on("interactionCreate", async (interaction) => {
    if (!interaction.isChatInputCommand()) return;

    const cmd = interaction.commandName;
    ensureUser(interaction.user.id, interaction.user.username);
    const userData = db[interaction.user.id];

    if (cmd === "inforanked") {
        const rankEmojis = ["🥉","🥉","🥉","🥈","🥈","🥈","🥇","🥇","🥇","🥇","💎","💎","💎","💎","💠","💠","💠","💠","👑"];

        const lines = ranks.map((r, i) => {
            const emoji = rankEmojis[i] || "🏅";
            const isCurrent = getRank(userData.points).name === r.name;
            const falta = r.points - userData.points;
            let status;
            if (isCurrent) status = "◀️ **você está aqui**";
            else if (falta <= 0) status = "✅ desbloqueado";
            else status = `faltam **${falta} pts**`;
            return `${emoji} **${r.name}** — ${r.points} pts | ${status}`;
        });

        return interaction.reply(`🏆 **TODOS OS RANKS**\n\n${lines.join("\n")}`);
    }

    if (cmd === "season") {
        return interaction.reply(`📅 Estamos na **Season ${seasonData.currentSeason}**`);
    }

    if (cmd === "help") {
        return interaction.reply(
`📋 **COMANDOS**

👤 **/profile [@user]** — Perfil completo do jogador
🏆 **/rank** — Seu rank atual
📊 **/top** — Top 10 por pontos
🎯 **/rankingkills** — Top 10 por kills
🧮 **/calc [kills] [posição]** — Simula pontos de uma partida
📅 **/season** — Season atual
📈 **/helppoints** — Sistema de pontos
🎖️ **/inforanked** — Ver todos os ranks e pontos necessários
📜 **/historico [@user]** — Últimas 5 partidas
🎮 **/partidas [@user]** — Total de partidas jogadas
🔥 **/booyahstreak [@user]** — Streak atual de booyahs
⚔️ **/duelo @user1 @user2** — Compara dois jogadores
📊 **/stats [@user]** — Médias e estatísticas
🔍 **/comparar @user** — Compara você com outro jogador
🎯 **/missao** — Missões semanais
🔮 **/previsao [@user]** — Partidas para subir de rank
🎲 **/sorteio** — Sorteia um jogador do ranking
🥇 **/mvp** — Jogador com mais kills

━━━━━━━━━━━━━━━━
🔒 **Apenas hosts:**
📤 **/enviar [@user] [kills] [posição]** — Registra partida

━━━━━━━━━━━━━━━━
🔒 **Apenas admins:**
➕ **/addhost** ➖ **/removehost**
💰 **/adicionarpontos** 🗑️ **/removerpontos**
🔄 **/resetseason** ❌ **/zerarjogador**`
        );
    }

    if (cmd === "helppoints") {
        return interaction.reply(
`📊 **SISTEMA DE PONTOS**

**Posição:**
🥇 Top 1 = +25 | 🥈 Top 2-3 = +15 | Top 4-5 = +10
Top 6-9 = +5 | Top 10 = 0
Top 11-20 = -10 | Top 21-30 = -20 | Top 31+ = -30

🎯 **Kill:** +4 pts cada
🏆 **Booyah (Top 1):** +10 pts bônus
🔥 **Streak (2+ booyahs seguidos):** +20% nos pontos

**Missões semanais:**
🎯 20 kills na semana = +50 pts
🏆 3 booyahs na semana = +80 pts
🎮 10 partidas na semana = +30 pts`
        );
    }

    if (cmd === "profile") {
        const target = interaction.options.getUser("user") || interaction.user;
        ensureUser(target.id, target.username);
        const data = db[target.id];
        const sorted = Object.entries(db).sort((a, b) => b[1].points - a[1].points);
        const pos = sorted.findIndex(x => x[0] === target.id) + 1;
        const rank = getRank(data.points);
        const next = getNextRank(data.points);
        const mediaKills = data.partidas > 0 ? (data.kills / data.partidas).toFixed(1) : "0.0";
        const mediaPosicao = data.historico && data.historico.length > 0
            ? (data.historico.reduce((acc, p) => acc + p.posicao, 0) / data.historico.length).toFixed(1)
            : "—";

        return interaction.reply(
`👤 **${target.username}**

🏆 ${rank.name}
⭐ ${data.points} pts
📍 Top #${pos}

🎮 ${data.partidas} partidas
🎯 ${data.kills} kills (média: ${mediaKills}/partida)
💥 ${data.booyah} booyahs
📍 Média de posição: ${mediaPosicao}
🔥 Streak atual: ${data.streak}

⬆️ Falta: ${next ? next.points - data.points + " pts" : "**RANK MÁXIMO**"}`
        );
    }

    if (cmd === "historico") {
        const target = interaction.options.getUser("user") || interaction.user;
        ensureUser(target.id, target.username);
        const data = db[target.id];

        if (!data.historico || data.historico.length === 0)
            return interaction.reply(`📜 **${target.username}** ainda não tem partidas registradas.`);

        const ultimas = data.historico.slice(-5).reverse();
        const lines = ultimas.map((p, i) => {
            const sinal = p.pontos >= 0 ? "+" : "";
            return `**${i + 1}.** Pos: #${p.posicao} | Kills: ${p.kills} | ${sinal}${p.pontos} pts${p.booyah ? " 🏆" : ""}`;
        });

        return interaction.reply(`📜 **Últimas partidas de ${target.username}:**\n\n${lines.join("\n")}`);
    }

    if (cmd === "partidas") {
        const target = interaction.options.getUser("user") || interaction.user;
        ensureUser(target.id, target.username);
        const data = db[target.id];
        return interaction.reply(`🎮 **${target.username}** jogou **${data.partidas}** partidas nessa season.`);
    }

    if (cmd === "booyahstreak") {
        const target = interaction.options.getUser("user") || interaction.user;
        ensureUser(target.id, target.username);
        const data = db[target.id];
        const emoji = data.streak >= 3 ? "🔥🔥🔥" : data.streak >= 2 ? "🔥🔥" : data.streak >= 1 ? "🔥" : "❄️";
        return interaction.reply(`${emoji} **${target.username}** tem uma streak de **${data.streak}** booyah(s) seguido(s).`);
    }

    if (cmd === "duelo") {
        const u1 = interaction.options.getUser("user1");
        const u2 = interaction.options.getUser("user2");
        ensureUser(u1.id, u1.username);
        ensureUser(u2.id, u2.username);
        const d1 = db[u1.id];
        const d2 = db[u2.id];
        const r1 = getRank(d1.points);
        const r2 = getRank(d2.points);
        const vencedor = d1.points > d2.points ? u1.username : d2.points > d1.points ? u2.username : "Empate!";

        return interaction.reply(
`⚔️ **DUELO**

👤 **${u1.username}**
🏆 ${r1.name} | ⭐ ${d1.points} pts | 🎯 ${d1.kills} kills | 💥 ${d1.booyah} booyahs

VS

👤 **${u2.username}**
🏆 ${r2.name} | ⭐ ${d2.points} pts | 🎯 ${d2.kills} kills | 💥 ${d2.booyah} booyahs

🥇 **Vencedor: ${vencedor}**`
        );
    }

    if (cmd === "rankingkills") {
        await interaction.deferReply();
        const top = Object.entries(db).sort((a, b) => b[1].kills - a[1].kills).slice(0, 10);
        if (!top.length) return interaction.editReply("Sem dados ainda.");

        const lines = await Promise.all(top.map(async ([id, data], i) => {
            let name = data.username;
            if (!name) {
                try { name = (await client.users.fetch(id)).username; }
                catch { name = `ID:${id}`; }
            }
            return `#${i + 1} **${name}** — ${data.kills} kills`;
        }));

        return interaction.editReply(`🎯 **TOP 10 KILLS**\n\n${lines.join("\n")}`);
    }

    if (cmd === "stats") {
        const target = interaction.options.getUser("user") || interaction.user;
        ensureUser(target.id, target.username);
        const data = db[target.id];
        const mediaKills = data.partidas > 0 ? (data.kills / data.partidas).toFixed(2) : "0.00";
        const taxaBooyah = data.partidas > 0 ? ((data.booyah / data.partidas) * 100).toFixed(1) : "0.0";
        const mediaPontos = data.partidas > 0 ? (data.points / data.partidas).toFixed(1) : "0.0";
        const mediaPosicao = data.historico && data.historico.length > 0
            ? (data.historico.reduce((acc, p) => acc + p.posicao, 0) / data.historico.length).toFixed(1)
            : "—";

        return interaction.reply(
`📊 **Stats de ${target.username}**

🎮 Partidas: ${data.partidas}
🎯 Kills totais: ${data.kills}
🎯 Média de kills: ${mediaKills}/partida
💥 Booyahs: ${data.booyah}
🏆 Taxa de booyah: ${taxaBooyah}%
⭐ Média de pontos: ${mediaPontos}/partida
📍 Média de posição: ${mediaPosicao}`
        );
    }

    if (cmd === "comparar") {
        const target = interaction.options.getUser("user");
        ensureUser(target.id, target.username);
        const me = userData;
        const them = db[target.id];
        const compare = (a, b) => a > b ? "✅" : a < b ? "❌" : "🟰";

        return interaction.reply(
`🔍 **${interaction.user.username} vs ${target.username}**

⭐ Pontos: ${me.points} ${compare(me.points, them.points)} vs ${them.points}
🎯 Kills: ${me.kills} ${compare(me.kills, them.kills)} vs ${them.kills}
💥 Booyahs: ${me.booyah} ${compare(me.booyah, them.booyah)} vs ${them.booyah}
🎮 Partidas: ${me.partidas} ${compare(me.partidas, them.partidas)} vs ${them.partidas}
🔥 Streak: ${me.streak} ${compare(me.streak, them.streak)} vs ${them.streak}`
        );
    }

    if (cmd === "missao") {
        const agora = Date.now();
        const semana = 7 * 24 * 60 * 60 * 1000;

        if (!userData.missao || agora - userData.missao.inicio > semana) {
            userData.missao = { inicio: agora, killsSemana: 0, booyahsSemana: 0, partidasSemana: 0, recompensas: { kills: false, booyahs: false, partidas: false } };
            saveDB();
        }

        const m = userData.missao;
        let recompensasMsg = "";

        if (m.killsSemana >= 20 && !m.recompensas.kills) {
            userData.points += 50;
            m.recompensas.kills = true;
            recompensasMsg += "\n🎉 Recompensa desbloqueada: 20 kills = **+50 pts**!";
            saveDB();
        }
        if (m.booyahsSemana >= 3 && !m.recompensas.booyahs) {
            userData.points += 80;
            m.recompensas.booyahs = true;
            recompensasMsg += "\n🎉 Recompensa desbloqueada: 3 booyahs = **+80 pts**!";
            saveDB();
        }
        if (m.partidasSemana >= 10 && !m.recompensas.partidas) {
            userData.points += 30;
            m.recompensas.partidas = true;
            recompensasMsg += "\n🎉 Recompensa desbloqueada: 10 partidas = **+30 pts**!";
            saveDB();
        }

        const bar = (atual, meta) => {
            const filled = Math.floor(Math.min(atual / meta, 1) * 10);
            return `[${"█".repeat(filled)}${"░".repeat(10 - filled)}] ${atual}/${meta}`;
        };

        return interaction.reply(
`🎯 **MISSÕES SEMANAIS**

🎯 20 kills → +50 pts
${bar(m.killsSemana, 20)} ${m.recompensas.kills ? "✅" : ""}

🏆 3 booyahs → +80 pts
${bar(m.booyahsSemana, 3)} ${m.recompensas.booyahs ? "✅" : ""}

🎮 10 partidas → +30 pts
${bar(m.partidasSemana, 10)} ${m.recompensas.partidas ? "✅" : ""}${recompensasMsg}`
        );
    }

    if (cmd === "previsao") {
        const target = interaction.options.getUser("user") || interaction.user;
        ensureUser(target.id, target.username);
        const data = db[target.id];
        const next = getNextRank(data.points);

        if (!next) return interaction.reply(`🏆 **${target.username}** já está no rank máximo — **Mestre**!`);

        const falta = next.points - data.points;
        const mediaKills = data.partidas > 0 ? data.kills / data.partidas : 5;
        const mediaPosicao = data.historico && data.historico.length > 0
            ? data.historico.reduce((acc, p) => acc + p.posicao, 0) / data.historico.length
            : 10;
        const kd = data.kills / Math.max(1, data.booyah);
        const mediaPontosPorPartida = calcularPontos({
            kills: Math.round(mediaKills),
            posicao: Math.round(mediaPosicao),
            booyah: mediaPosicao <= 1,
            kd
        });
        const estimativa = mediaPontosPorPartida > 0 ? Math.ceil(falta / mediaPontosPorPartida) : "∞";

        return interaction.reply(
`🔮 **Previsão para ${target.username}**

Rank atual: **${getRank(data.points).name}**
Próximo rank: **${next.name}**
Faltam: **${falta} pts**

Com base na sua média de **${mediaPontosPorPartida > 0 ? mediaPontosPorPartida : "??"} pts/partida**:
📅 Estimativa: **~${estimativa} partidas** para subir`
        );
    }

    if (cmd === "mvp") {
        await interaction.deferReply();
        const entries = Object.entries(db).sort((a, b) => b[1].kills - a[1].kills);
        if (!entries.length) return interaction.editReply("Sem dados ainda.");

        const [id, data] = entries[0];
        let name = data.username;
        if (!name) {
            try { name = (await client.users.fetch(id)).username; }
            catch { name = `ID:${id}`; }
        }
        return interaction.editReply(`🥇 **MVP da Season ${seasonData.currentSeason}**\n\n👤 **${name}** com **${data.kills} kills** no total!`);
    }

    if (cmd === "sorteio") {
        await interaction.deferReply();
        const entries = Object.entries(db).filter(([, d]) => d.partidas > 0);
        if (entries.length < 2) return interaction.editReply("Poucos jogadores para sortear.");

        const [id, data] = entries[Math.floor(Math.random() * entries.length)];
        let name = data.username;
        if (!name) {
            try { name = (await client.users.fetch(id)).username; }
            catch { name = `ID:${id}`; }
        }
        return interaction.editReply(`🎲 **SORTEIO**\n\nO sortudo é... **${name}**! 🎉\n(${getRank(data.points).name} — ${data.points} pts)`);
    }

    if (cmd === "calc") {
        const kills = interaction.options.getInteger("kills");
        const posicao = interaction.options.getInteger("posicao");
        const booyah = posicao === 1;
        const kd = userData.kills / Math.max(1, userData.booyah);
        let pontos = calcularPontos({ kills, posicao, booyah, kd });
        if (booyah && userData.streak >= 1) pontos = Math.floor(pontos * 1.2);
        return interaction.reply(`🧮 ${pontos > 0 ? "+" : ""}${pontos} pts`);
    }

    if (cmd === "enviar") {
        if (!isHost(interaction.user.id))
            return interaction.reply({ content: "Apenas hosts podem usar esse comando.", ephemeral: true });

        const target = interaction.options.getUser("user");
        const kills = interaction.options.getInteger("kills");
        const posicao = interaction.options.getInteger("posicao");
        const booyah = posicao === 1;

        ensureUser(target.id, target.username);
        let data = db[target.id];
        const kd = data.kills / Math.max(1, data.booyah);
        let pontos = calcularPontos({ kills, posicao, booyah, kd });

        if (booyah) {
            data.streak++;
            if (data.streak >= 2) pontos = Math.floor(pontos * 1.2);
        } else {
            data.streak = 0;
        }

        data.points = Math.max(0, data.points + pontos);
        data.kills += kills;
        data.partidas++;
        if (booyah) data.booyah++;

        data.historico.push({ posicao, kills, pontos, booyah, data: Date.now() });
        if (data.historico.length > 20) data.historico.shift();

        // Missões semanais
        const semana = 7 * 24 * 60 * 60 * 1000;
        if (!data.missao || Date.now() - data.missao.inicio > semana) {
            data.missao = { inicio: Date.now(), killsSemana: 0, booyahsSemana: 0, partidasSemana: 0, recompensas: { kills: false, booyahs: false, partidas: false } };
        }
        data.missao.killsSemana += kills;
        data.missao.partidasSemana++;
        if (booyah) data.missao.booyahsSemana++;

        saveDB();

        const rankAtual = getRank(data.points);
        const hora = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
        await enviarLog(interaction.guild,
`📋 **LOG DE PARTIDA** — ${hora}
👤 Jogador: **${target.username}**
🎯 Kills: **${kills}** | 📍 Posição: **#${posicao}**${booyah ? " 🏆 BOOYAH" : ""}
${pontos >= 0 ? "📈" : "📉"} Pontos: **${pontos > 0 ? "+" : ""}${pontos} pts**
⭐ Total atual: **${data.points} pts** (${rankAtual.name})
🔧 Registrado por: **${interaction.user.username}**`
        );

        return interaction.reply(`${pontos > 0 ? "+" : ""}${pontos} pts para **${target.username}**`);
    }

    if (cmd === "top") {
        await interaction.deferReply();
        const top = Object.entries(db).sort((a, b) => b[1].points - a[1].points).slice(0, 10);
        if (!top.length) return interaction.editReply("Sem dados ainda.");

        const lines = await Promise.all(top.map(async ([id, data], i) => {
            let name = data.username;
            if (!name) {
                try { name = (await client.users.fetch(id)).username; }
                catch { name = `ID:${id}`; }
            }
            return `#${i + 1} **${name}** — ${data.points} pts (${getRank(data.points).name})`;
        }));

        return interaction.editReply(`🏆 **TOP 10**\n\n${lines.join("\n")}`);
    }

    if (cmd === "rank") {
        const rank = getRank(userData.points);
        const next = getNextRank(userData.points);
        return interaction.reply(`🏆 ${rank.name}\n⭐ ${userData.points} pts\n⬆️ Falta ${next ? next.points - userData.points : 0} pts`);
    }

    if (cmd === "resetseason") {
        if (!interaction.memberPermissions.has(PermissionsBitField.Flags.Administrator))
            return interaction.reply({ content: "Sem permissão.", ephemeral: true });

        seasonData.history[seasonData.currentSeason] = db;
        seasonData.currentSeason += 1;
        saveSeason();
        db = {};
        saveDB();
        return interaction.reply(`🔥 Nova Season iniciada: **Season ${seasonData.currentSeason}**`);
    }

    if (cmd === "addhost") {
        if (!interaction.memberPermissions.has(PermissionsBitField.Flags.Administrator))
            return interaction.reply({ content: "Sem permissão.", ephemeral: true });

        const user = interaction.options.getUser("user");
        if (!hosts.includes(user.id)) hosts.push(user.id);
        saveHosts();
        return interaction.reply(`✅ ${user.username} adicionado como host.`);
    }

    if (cmd === "removehost") {
        if (!interaction.memberPermissions.has(PermissionsBitField.Flags.Administrator))
            return interaction.reply({ content: "Sem permissão.", ephemeral: true });

        const user = interaction.options.getUser("user");
        hosts = hosts.filter(id => id !== user.id);
        saveHosts();
        return interaction.reply(`✅ ${user.username} removido dos hosts.`);
    }

    if (cmd === "adicionarpontos") {
        if (!interaction.memberPermissions.has(PermissionsBitField.Flags.Administrator))
            return interaction.reply({ content: "Sem permissão.", ephemeral: true });

        const user = interaction.options.getUser("user");
        const quantidade = interaction.options.getInteger("quantidade");
        ensureUser(user.id, user.username);
        db[user.id].points += quantidade;
        saveDB();
        const hora = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
        await enviarLog(interaction.guild,
`📋 **LOG — PONTOS ADICIONADOS** — ${hora}
👤 Jogador: **${user.username}**
💰 Adicionado: **+${quantidade} pts**
⭐ Total atual: **${db[user.id].points} pts** (${getRank(db[user.id].points).name})
🔧 Admin: **${interaction.user.username}**`
        );
        return interaction.reply(`✅ **+${quantidade} pts** adicionados para **${user.username}**. Total: ${db[user.id].points} pts`);
    }

    if (cmd === "removerpontos") {
        if (!interaction.memberPermissions.has(PermissionsBitField.Flags.Administrator))
            return interaction.reply({ content: "Sem permissão.", ephemeral: true });

        const user = interaction.options.getUser("user");
        const quantidade = interaction.options.getInteger("quantidade");
        ensureUser(user.id, user.username);
        db[user.id].points = Math.max(0, db[user.id].points - quantidade);
        saveDB();
        const hora2 = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
        await enviarLog(interaction.guild,
`📋 **LOG — PONTOS REMOVIDOS** — ${hora2}
👤 Jogador: **${user.username}**
🗑️ Removido: **-${quantidade} pts**
⭐ Total atual: **${db[user.id].points} pts** (${getRank(db[user.id].points).name})
🔧 Admin: **${interaction.user.username}**`
        );
        return interaction.reply(`✅ **-${quantidade} pts** removidos de **${user.username}**. Total: ${db[user.id].points} pts`);
    }

    if (cmd === "zerarjogador") {
        if (!interaction.memberPermissions.has(PermissionsBitField.Flags.Administrator))
            return interaction.reply({ content: "Sem permissão.", ephemeral: true });

        const user = interaction.options.getUser("user");
        db[user.id] = { points: 0, kills: 0, booyah: 0, streak: 0, partidas: 0, historico: [], username: user.username };
        saveDB();
        const hora3 = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
        await enviarLog(interaction.guild,
`📋 **LOG — JOGADOR ZERADO** — ${hora3}
👤 Jogador: **${user.username}**
❌ Todos os dados foram zerados
🔧 Admin: **${interaction.user.username}**`
        );
        return interaction.reply(`✅ **${user.username}** foi zerado.`);
    }
});

client.login(TOKEN);
