import { Client, GatewayIntentBits, Partials, REST, Routes, SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, Colors } from "discord.js";
import OpenAI from "openai";
import { createServer } from "http";

const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const CHANNEL_ID = process.env.DISCORD_CHANNEL_ID;
const LOG_CHANNEL_ID = process.env.DISCORD_LOG_CHANNEL_ID;
const GROQ_API_KEY = process.env.GROQ_API_KEY;

if (!DISCORD_TOKEN) throw new Error("DISCORD_TOKEN manquant");
if (!CHANNEL_ID) throw new Error("DISCORD_CHANNEL_ID manquant");
if (!GROQ_API_KEY) throw new Error("GROQ_API_KEY manquant");

const openai = new OpenAI({ apiKey: GROQ_API_KEY, baseURL: "https://api.groq.com/openai/v1" });
const conversationHistory = new Map();

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers],
  partials: [Partials.Channel, Partials.Message],
});

async function sendLog(embed) {
  if (!LOG_CHANNEL_ID) return;
  try {
    const ch = await client.channels.fetch(LOG_CHANNEL_ID);
    if (ch) await ch.send({ embeds: [embed] });
  } catch (err) { console.error("Erreur log :", err.message); }
}

async function getAIResponse(userId, userMessage) {
  const history = conversationHistory.get(userId) ?? [];
  history.push({ role: "user", content: userMessage });
  if (history.length > 20) history.splice(0, history.length - 20);
  const response = await openai.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    max_tokens: 1000,
    messages: [
      { role: "system", content: `Tu es un assistant Discord sympa qui parle comme un jeune français. Tu comprends et utilises le langage jeune naturellement.

Langage que tu comprends : cv/sava = ça va, tfq/tfk = tu fais quoi, jsp = je sais pas, jpp = j'en peux plus, mdr/lol = mort de rire, osef = on s'en fout, wsh/wesh = salut, frr/frd = frère, cc = coucou, stp = s'il te plaît, pk = pourquoi, bcp = beaucoup, ms = mais, pr = pour, ac = avec, nn = non, ouais/ouep = oui, fr = franchement, gg = bien joué, g = j'ai, t = tu es, ya/ya pas = il y a/il n'y a pas, cimer = merci, ouf = c'est dingue, relou = chiant, chelou = louche, ngl = honnêtement, bg = beau gosse.

Réponds de façon naturelle, détendue et concise, comme un ami. Utilise ces expressions si c'est naturel dans la conversation.` },
      ...history,
    ],
  });
  const reply = response.choices[0]?.message?.content ?? "Pas de réponse.";
  history.push({ role: "assistant", content: reply });
  conversationHistory.set(userId, history);
  return reply;
}

const commands = [
  new SlashCommandBuilder().setName("help").setDescription("Aide").toJSON(),
  new SlashCommandBuilder().setName("ban").setDescription("Bannir [ADMIN]").setDefaultMemberPermissions(PermissionFlagsBits.BanMembers).addUserOption(o => o.setName("utilisateur").setDescription("Cible").setRequired(true)).addStringOption(o => o.setName("raison").setDescription("Raison")).toJSON(),
  new SlashCommandBuilder().setName("kick").setDescription("Expulser [ADMIN]").setDefaultMemberPermissions(PermissionFlagsBits.KickMembers).addUserOption(o => o.setName("utilisateur").setDescription("Cible").setRequired(true)).addStringOption(o => o.setName("raison").setDescription("Raison")).toJSON(),
  new SlashCommandBuilder().setName("mute").setDescription("Muter [ADMIN]").setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).addUserOption(o => o.setName("utilisateur").setDescription("Cible").setRequired(true)).addIntegerOption(o => o.setName("duree").setDescription("Minutes").setRequired(true).setMinValue(1).setMaxValue(40320)).addStringOption(o => o.setName("raison").setDescription("Raison")).toJSON(),
  new SlashCommandBuilder().setName("unmute").setDescription("Démuter [ADMIN]").setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).addUserOption(o => o.setName("utilisateur").setDescription("Cible").setRequired(true)).toJSON(),
  new SlashCommandBuilder().setName("clear").setDescription("Supprimer messages [ADMIN]").setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages).addIntegerOption(o => o.setName("nombre").setDescription("1-100").setRequired(true).setMinValue(1).setMaxValue(100)).toJSON(),
  new SlashCommandBuilder().setName("reset").setDescription("Réinitialiser historique IA").toJSON(),
];

client.once("clientReady", async () => {
  console.log(`✅ Bot connecté : ${client.user.tag}`);
  client.guilds.cache.forEach(g => console.log(`🌐 Serveur : ${g.name}`));
  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
  console.log("✅ Commandes enregistrées !");
  await sendLog(new EmbedBuilder().setColor(Colors.Green).setTitle("🟢 Bot démarré").setDescription(`**${client.user.tag}** est en ligne.`).setTimestamp());
});

client.on("messageCreate", async (message) => {
  if (message.author.bot || message.channel.id !== CHANNEL_ID) return;
  const typing = setInterval(() => message.channel.sendTyping().catch(() => {}), 5000);
  message.channel.sendTyping().catch(() => {});
  try {
    const reply = await getAIResponse(message.author.id, message.content);
    clearInterval(typing);
    const chunks = reply.match(/[\s\S]{1,2000}/g) ?? [reply];
    for (const chunk of chunks) await message.reply(chunk);
  } catch (err) {
    clearInterval(typing);
    await message.reply("❌ Erreur IA. Réessaie dans quelques secondes.");
  }
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  try {
    const { commandName } = interaction;

    if (commandName === "help") {
      const isAdmin = interaction.member.permissions.has(PermissionFlagsBits.Administrator) || interaction.member.permissions.has(PermissionFlagsBits.BanMembers);
      await interaction.reply({ embeds: [new EmbedBuilder().setTitle("🤖 Aide du Bot").setColor(0x5865f2).setDescription("Écris dans ce salon et je te répondrai avec l'IA !").addFields({ name: "🔄 `/reset`", value: "Réinitialise ton historique." }).setTimestamp()] });
      if (isAdmin) await interaction.followUp({ embeds: [new EmbedBuilder().setTitle("🛡️ Commandes Admin").setColor(0xff0000).addFields({ name: "🔨 `/ban @user [raison]`", value: "Bannit définitivement." }, { name: "👢 `/kick @user [raison]`", value: "Expulse (peut revenir)." }, { name: "🔇 `/mute @user <min> [raison]`", value: "Silence temporaire." }, { name: "🔊 `/unmute @user`", value: "Retire le silence." }, { name: "🗑️ `/clear <nombre>`", value: "Supprime 1-100 messages." }).setTimestamp()], ephemeral: true });
      return;
    }

    if (commandName === "reset") {
      conversationHistory.delete(interaction.user.id);
      await interaction.reply({ content: "✅ Historique réinitialisé !", ephemeral: true });
      return;
    }

    const target = interaction.options.getMember("utilisateur");
    const raison = interaction.options.getString("raison") ?? "Aucune raison fournie";

    if (commandName === "ban") {
      if (!target?.bannable) { await interaction.reply({ content: "❌ Impossible de bannir.", ephemeral: true }); return; }
      await target.ban({ reason: raison });
      const embed = new EmbedBuilder().setColor(Colors.Red).setTitle("🔨 Membre banni").addFields({ name: "Utilisateur", value: target.user.tag, inline: true }, { name: "Par", value: interaction.user.tag, inline: true }, { name: "Raison", value: raison }).setTimestamp();
      await interaction.reply({ embeds: [embed] }); await sendLog(embed);
    }
    if (commandName === "kick") {
      if (!target?.kickable) { await interaction.reply({ content: "❌ Impossible d'expulser.", ephemeral: true }); return; }
      await target.kick(raison);
      const embed = new EmbedBuilder().setColor(Colors.Orange).setTitle("👢 Membre expulsé").addFields({ name: "Utilisateur", value: target.user.tag, inline: true }, { name: "Par", value: interaction.user.tag, inline: true }, { name: "Raison", value: raison }).setTimestamp();
      await interaction.reply({ embeds: [embed] }); await sendLog(embed);
    }
    if (commandName === "mute") {
      if (!target?.moderatable) { await interaction.reply({ content: "❌ Impossible de muter.", ephemeral: true }); return; }
      const duree = interaction.options.getInteger("duree");
      const fin = new Date(Date.now() + duree * 60 * 1000);
      await target.timeout(duree * 60 * 1000, raison);
      const embed = new EmbedBuilder().setColor(Colors.Yellow).setTitle("🔇 Membre muté").addFields({ name: "Utilisateur", value: target.user.tag, inline: true }, { name: "Par", value: interaction.user.tag, inline: true }, { name: "Durée", value: `${duree} min`, inline: true }, { name: "Fin", value: `<t:${Math.floor(fin.getTime() / 1000)}:F>`, inline: true }, { name: "Raison", value: raison }).setTimestamp();
      await interaction.reply({ embeds: [embed] }); await sendLog(embed);
    }
    if (commandName === "unmute") {
      await target.timeout(null);
      const embed = new EmbedBuilder().setColor(Colors.Green).setTitle("🔊 Silence retiré").addFields({ name: "Utilisateur", value: target.user.tag, inline: true }, { name: "Par", value: interaction.user.tag, inline: true }).setTimestamp();
      await interaction.reply({ embeds: [embed] }); await sendLog(embed);
    }
    if (commandName === "clear") {
      const nombre = interaction.options.getInteger("nombre");
      await interaction.deferReply({ ephemeral: true });
      const deleted = await interaction.channel.bulkDelete(nombre, true);
      await interaction.editReply({ content: `✅ ${deleted.size} message(s) supprimé(s).` });
      await sendLog(new EmbedBuilder().setColor(Colors.Blurple).setTitle("🗑️ Messages supprimés").addFields({ name: "Nombre", value: `${deleted.size}`, inline: true }, { name: "Par", value: interaction.user.tag, inline: true }).setTimestamp());
    }
  } catch (err) {
    const msg = "❌ Une erreur est survenue.";
    if (interaction.replied || interaction.deferred) await interaction.followUp({ content: msg, ephemeral: true }).catch(() => {});
    else await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
  }
});

client.on("error", (err) => console.error("Erreur :", err.message));
process.on("unhandledRejection", (err) => console.error("Erreur :", err));

const PORT = process.env.PORT || 3000;
createServer((req, res) => { res.writeHead(200); res.end("Bot en ligne ✅"); }).listen(PORT, () => console.log(`🌐 HTTP actif sur port ${PORT}`));

console.log("🚀 Démarrage...");
client.login(DISCORD_TOKEN);
