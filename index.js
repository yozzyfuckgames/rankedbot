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
    intents: [GatewayIntentBits.Guilds]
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

// ===== COMANDOS =====
const commands = [
    new SlashCommandBuilder().setName("rank").setDescription("Ver rank"),
    new SlashCommandBuilder().setName("top").setDescription("Leaderboard"),
    new SlashCommandBuilder().setName("help").setDescription("Comandos"),
    new SlashCommandBuilder().setName("helppoints").setDescription("Sistema de pontos"),
    new SlashCommandBuilder().setName("season").setDescription("Ver season atual"),
    new SlashCommandBuilder().setName("resetseason").setDescription("Resetar season"),

    new SlashCommandBuilder()
        .setName("profile")
        .setDescription("Ver perfil")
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

    if (!db[interaction.user.id]) {
        db[interaction.user.id] = { points: 0, kills: 0, booyah: 0, streak: 0 };
    }

    const userData = db[interaction.user.id];

    if (cmd === "season") {
        return interaction.reply(`📅 Estamos na **Season ${seasonData.currentSeason}**`);
    }

    if (cmd === "help") {
        return interaction.reply(
`📋 **COMANDOS**

👤 **/profile [@user]** — Veja seu perfil ou o de outro jogador (rank, pontos, kills, booyah)

🏆 **/rank** — Veja seu rank atual e quantos pontos faltam para subir

📊 **/top** — Ranking dos top 10 jogadores com mais pontos

🧮 **/calc [kills] [posição]** — Simula quantos pontos você ganharia em uma partida

📅 **/season** — Veja qual season está ativa no momento

📈 **/helppoints** — Explicação completa do sistema de pontos

━━━━━━━━━━━━━━━━
🔒 **Apenas hosts:**
📤 **/enviar [@user] [kills] [posição]** — Registra o resultado de uma partida para um jogador

━━━━━━━━━━━━━━━━
🔒 **Apenas admins:**
➕ **/addhost [@user]** — Adiciona um host
➖ **/removehost [@user]** — Remove um host
🔄 **/resetseason** — Reseta a season e salva o histórico`
        );
    }

    if (cmd === "helppoints") {
        return interaction.reply(
`📊 SISTEMA

Top 1 = +25 | Top 2-3 = +15 | Top 4-5 = +10 | Top 6-9 = +5
Top 10 = 0 | Top 11-20 = -10 | Top 21-30 = -20 | Top 31+ = -30

🎯 Kill: +4
🏆 Booyah (Top 1): +10
🔥 Streak (2+ booyah seguidos): +20%`
        );
    }

    if (cmd === "profile") {
        const target = interaction.options.getUser("user") || interaction.user;
        if (!db[target.id]) db[target.id] = { points: 0, kills: 0, booyah: 0, streak: 0 };

        const data = db[target.id];
        const sorted = Object.entries(db).sort((a, b) => b[1].points - a[1].points);
        const pos = sorted.findIndex(x => x[0] === target.id) + 1;
        const rank = getRank(data.points);
        const next = getNextRank(data.points);

        return interaction.reply(
`👤 ${target.username}

🏆 ${rank.name}
⭐ ${data.points} pts
📍 Top #${pos}

🎯 ${data.kills} kills
💥 ${data.booyah} booyah

⬆️ Falta: ${next ? next.points - data.points : 0} pts`
        );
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

        if (!db[target.id]) db[target.id] = { points: 0, kills: 0, booyah: 0, streak: 0 };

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
        if (booyah) data.booyah++;

        // ✅ Salva o username no db para usar no /top
        data.username = target.username;

        saveDB();

        return interaction.reply(`${pontos > 0 ? "+" : ""}${pontos} pts para **${target.username}**`);
    }

    // ===== /top — corrigido para mostrar nomes =====
    if (cmd === "top") {
        await interaction.deferReply();

        const top = Object.entries(db)
            .sort((a, b) => b[1].points - a[1].points)
            .slice(0, 10);

        if (!top.length) return interaction.editReply("Sem dados ainda.");

        const lines = await Promise.all(top.map(async ([id, data], i) => {
            // Usa username salvo no db, ou busca no Discord, ou mostra ID
            let name = data.username;
            if (!name) {
                try {
                    const user = await client.users.fetch(id);
                    name = user.username;
                } catch {
                    name = `ID:${id}`;
                }
            }
            const rank = getRank(data.points);
            return `#${i + 1} **${name}** — ${data.points} pts (${rank.name})`;
        }));

        return interaction.editReply(lines.join("\n"));
    }

    if (cmd === "rank") {
        const rank = getRank(userData.points);
        const next = getNextRank(userData.points);
        return interaction.reply(
            `🏆 ${rank.name}\n⭐ ${userData.points} pts\n⬆️ Falta ${next ? next.points - userData.points : 0} pts`
        );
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
});

client.login(TOKEN);
