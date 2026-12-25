const fs = require('fs-extra');
const path = require('path');
const { EmbedBuilder } = require('discord.js');

const STATS_ROLE_ID = '1490133596709584976';
const RESULTS_CHANNEL_ID = '1359414548184043570';
const ANNOUNCE_CHANNEL_ID = '1487129504857067530';
const LOG_CHANNEL_ID = '1569806154098409512';
const MAX_ROUNDS = 10;

const WINS_FILE = path.join(__dirname, 'wins.json');

// 25 رسالة تتويج عشوائية — كل رسالة تحتوي على @everyone ومنشن الفائز
const CROWN_MESSAGES = [
  (name, id) => `@everyone\n👑 كابيتانو التقسيمات: **${name}** <@${id}>\nحضر بثبات وحسم المواجهات بانتصارات متتالية تؤكد أحقيته بالصدارة وتضعه في مقدمة الترتيب عن جدارة واستحقاق.`,
  (name, id) => `@everyone\n🏆 مبروك التتويج للكابيتانو **${name}** <@${id}>\nفرض حضوره منذ البداية وأثبت بالأرقام أنه الأجدر باللقب بعدما جمع التفوق والانضباط في كل جولة.`,
  (name, id) => `@everyone\n🔥 كابيتانو الجولة: **${name}** <@${id}>\nترجم الخبرة إلى نتائج واضحة وأنهى المنافسات متصدراً المشهد بروح عالية واستحقاق كامل.`,
  (name, id) => `@everyone\n⚡ الصدارة للكابيتانو **${name}** <@${id}>\nلم يترك مجالاً للشك بعدما حسم القمم الواحد تلو الآخر ليعتلي الصدارة ويستلم اللقب عن جدارة.`,
  (name, id) => `@everyone\n🎯 تتويج مستحق للكابيتانو **${name}** <@${id}>\nأدار المواجهات بذكاء وثبات حتى استحق المركز الأول وتوج نفسه بطلاً للتقسيمات بكل اقتدار.`,
  (name, id) => `@everyone\n🏅 قمة الترتيب: **${name}** <@${id}>\nأداء ثابت لا يعرف التراجع جعل اسمه يتصدر الجميع بعد 10 تقسيمات حماسية.`,
  (name, id) => `@everyone\n🌟 ألف مبروك **${name}** <@${id}>\nأثبت أن الحسم الحقيقي داخل الميدان وأنهى السلسلة في المركز الأول بجدارة.`,
  (name, id) => `@everyone\n💎 نجم الكابيتانو: **${name}** <@${id}>\nتألق في أصعب اللحظات وفرض كلمته حتى خطف الصدارة عن باقي المنافسين.`,
  (name, id) => `@everyone\n🚀 انتصار مستحق لـ **${name}** <@${id}>\nجمع بين السرعة والانضباط ليحصد اللقب بعد منافسة قوية حتى النفس الأخير.`,
  (name, id) => `@everyone\n⚔️ حسم اللقب **${name}** <@${id}>\nكل جولة كانت شاهداً على تفوقه حتى اعتلى القمة رسمياً.`,
  (name, id) => `@everyone\n🛡️ ملك الصدارة: **${name}** <@${id}>\nدفاع وهجوم متكاملان قاداها نحو المركز الأول بكل ثقة.`,
  (name, id) => `@everyone\n✨ تتويج رسمي لـ **${name}** <@${id}>\nلا يكتفي بالحضور بل يفرض السيطرة ويحسم الترتيب لصالحه.`,
  (name, id) => `@everyone\n🎖️ الفائز باللقب: **${name}** <@${id}>\nأرقام تتحدث عن نفسها ونتيجة تعكس تعباً وجهداً طوال التقسيمات.`,
  (name, id) => `@everyone\n🔱 عاد وأخذ حقه **${name}** <@${id}>\nأقوى سلسلة انتصارات تضع البطل في مكانه الطبيعي بالصدارة.`,
  (name, id) => `@everyone\n💥 سيطرة كاملة لـ **${name}** <@${id}>\nحسم المواجهات الكبرى واستحق أن يُرفع اسمه في مقدمة الجميع.`,
  (name, id) => `@everyone\n🏆 بطل السلسلة: **${name}** <@${id}>\nثبات مذهل في النتائج جعل التتويج من نصيبه دون أي منازع.`,
  (name, id) => `@everyone\n👑 اسم يستحق اللقب: **${name}** <@${id}>\nأنهى العشر تقسيمات متفوقاً على الجميع بأداء لا يُنسى.`,
  (name, id) => `@everyone\n🔥 حكاية تفوق لـ **${name}** <@${id}>\nمن أول جولة حتى الأخيرة كان العنوان الأبرز في الترتيب.`,
  (name, id) => `@everyone\n🌟 توجّه الميدان بـ **${name}** <@${id}>\nأصرار واضح ونفس طويل حسم الصدارة في النهاية.`,
  (name, id) => `@everyone\n⚡ المركز الأول لـ **${name}** <@${id}>\nتفوّق مستحق بعد سلسلة قوية أثبت فيها أنه الرقم واحد.`,
  (name, id) => `@everyone\n🎯 ختمها بذهب **${name}** <@${id}>\nأدار كل مواجهة بتركيز عالٍ حتى استحق التتويج الكامل.`,
  (name, id) => `@everyone\n🏅 صدارة بجدارة لـ **${name}** <@${id}>\nلم يتنازل عن طموحه وحسم اللقب في نهاية المطاف.`,
  (name, id) => `@everyone\n💎 بطل التحدي: **${name}** <@${id}>\nحضور طاغٍ ونتائج حاسمة وضعته في القمة.`,
  (name, id) => `@everyone\n🚀 تتويج يليق بـ **${name}** <@${id}>\nأثبت أن الجدارة تُنتزع انتصاراً بعد انتصار.`,
  (name, id) => `@everyone\n⚔️ ختام ذهبي لـ **${name}** <@${id}>\nمتصدر الترتيب عن استحقاق بعد جولات مليئة بالندية.`
];

function getDefaultData() {
  return {
    rounds: 0,
    wins: {}
  };
}

async function loadWinsData() {
  await fs.ensureFile(WINS_FILE);
  try {
    const data = await fs.readJson(WINS_FILE);
    return {
      rounds: typeof data.rounds === 'number' ? data.rounds : 0,
      wins: data.wins && typeof data.wins === 'object' ? data.wins : {}
    };
  } catch {
    const fresh = getDefaultData();
    await fs.writeJson(WINS_FILE, fresh, { spaces: 2 });
    return fresh;
  }
}

async function saveWinsData(data) {
  await fs.writeJson(WINS_FILE, data, { spaces: 2 });
}

function extractWinnerId(content) {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const match = line.match(/^(?:الفائز|الفايز)\s*:?\s*(.*)$/i);
    if (!match) continue;

    const sameLineMention = match[1].match(/<@!?(\d+)>/);
    if (sameLineMention) return sameLineMention[1];

    const nextLine = (lines[i + 1] || '').trim();
    const nextLineMention = nextLine.match(/<@!?(\d+)>/);
    if (nextLineMention) return nextLineMention[1];
  }
  return null;
}

function buildLeaderboardEmbed(data, title) {
  const entries = Object.entries(data.wins)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  const description = entries.length
    ? entries
        .slice(0, 15)
        .map(([userId, count], idx) => `**${idx + 1}.** <@${userId}> — **${count}** فوز`)
        .join('\n')
    : 'لا توجد انتصارات مسجلة حالياً.';

  return new EmbedBuilder()
    .setColor(0x2b2d31)
    .setTitle(title)
    .setDescription(description)
    .setFooter({ text: `التقسيمات: ${data.rounds}/${MAX_ROUNDS}` })
    .setTimestamp();
}

async function sendLog(client, text) {
  try {
    const logChannel = await client.channels.fetch(LOG_CHANNEL_ID);
    if (logChannel && logChannel.isTextBased()) {
      await logChannel.send(text);
    }
  } catch (err) {
    console.error('[winsSystem] Log error:', err.message);
  }
}

async function announceAndReset(client, data) {
  const entries = Object.entries(data.wins)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  const announceChannel = await client.channels.fetch(ANNOUNCE_CHANNEL_ID).catch(() => null);

  if (entries.length && announceChannel && announceChannel.isTextBased()) {
    const topEmbed = buildLeaderboardEmbed(data, `🏆 الأكثر فوزاً (${MAX_ROUNDS}/${MAX_ROUNDS})`);
    await announceChannel.send({ embeds: [topEmbed] });

    const [topUserId, topWins] = entries[0];
    let displayName = topUserId;

    try {
      const member = await announceChannel.guild.members.fetch(topUserId);
      displayName = member.displayName;
    } catch {
      // Fallback to ID if member left
    }

    const template = CROWN_MESSAGES[Math.floor(Math.random() * CROWN_MESSAGES.length)];
    const message = template(displayName, topUserId);

    await announceChannel.send({
      content: message,
      allowedMentions: { parse: ['everyone', 'users'] }
    });

    await sendLog(
      client,
      `🏆 تم تتويج <@${topUserId}> (**${topWins}** فوز) بعد اكتمال ${MAX_ROUNDS}/${MAX_ROUNDS} تقسيمات وتم تصفير الجولة.`
    );
  }

  data.rounds = 0;
  data.wins = {};
  await saveWinsData(data);
}

function initWinsSystem(client) {
  client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;

    const data = await loadWinsData();

    if (message.channel.id === RESULTS_CHANNEL_ID) {
      const winnerId = extractWinnerId(message.content);
      if (winnerId) {
        data.wins[winnerId] = (data.wins[winnerId] || 0) + 1;
        await saveWinsData(data);
        await message.reply(`تم تسجيل الفوز لصالح <@${winnerId}>`);
      }
      return;
    }

    const hasRole = message.member?.roles?.cache?.has(STATS_ROLE_ID);
    if (!hasRole) return;

    const args = message.content.trim().split(/\s+/);
    const cmd = args[0].toLowerCase();

    if (cmd === '!done') {
      let nextRounds = data.rounds + 1;
      if (args[1] !== undefined) {
        const parsed = parseInt(args[1], 10);
        if (Number.isNaN(parsed) || parsed < 1 || parsed > MAX_ROUNDS) {
          return message.reply(`اكتب رقماً صحيحاً بين 1 و ${MAX_ROUNDS}.`);
        }
        nextRounds = parsed;
      }

      data.rounds = Math.min(nextRounds, MAX_ROUNDS);
      await saveWinsData(data);

      await message.channel.send(`تم تسجيل تقسيمة ${data.rounds}/${MAX_ROUNDS}`);
      await message.delete().catch(() => null);

      if (data.rounds >= MAX_ROUNDS) {
        await announceAndReset(client, data);
      }
      return;
    }

    if (cmd === '!wins' || cmd === '!ترتيب') {
      const embed = buildLeaderboardEmbed(data, 'ترتيب الفائزين الحالي');
      return message.reply({ embeds: [embed] });
    }

    if (cmd === '!addwin') {
      const target = message.mentions.users.first();
      const amount = args[2] ? parseInt(args[2], 10) : 1;
      if (!target || Number.isNaN(amount) || amount <= 0) {
        return message.reply('الاستخدام: `!addwin @عضو [العدد]`');
      }

      data.wins[target.id] = (data.wins[target.id] || 0) + amount;
      await saveWinsData(data);
      await message.reply(`تمت إضافة **${amount}** فوز لـ <@${target.id}> (المجموع: **${data.wins[target.id]}**).`);
      await sendLog(
        client,
        `➕ لوج الفوز: <@${message.author.id}> أضاف **${amount}** فوز لـ <@${target.id}> (الإجمالي: **${data.wins[target.id]}**).`
      );
      return;
    }

    if (cmd === '!removewin' || cmd === '!delwin') {
      const target = message.mentions.users.first();
      const amount = args[2] ? parseInt(args[2], 10) : 1;
      if (!target || Number.isNaN(amount) || amount <= 0) {
        return message.reply('الاستخدام: `!removewin @عضو [العدد]`');
      }

      const current = data.wins[target.id] || 0;
      const updated = Math.max(0, current - amount);
      data.wins[target.id] = updated;
      await saveWinsData(data);
      await message.reply(`تم حذف **${amount}** فوز من <@${target.id}> (المتبقي: **${updated}**).`);
      await sendLog(
        client,
        `➖ لوج الفوز: <@${message.author.id}> حذف **${amount}** فوز من <@${target.id}> (المتبقي: **${updated}**).`
      );
      return;
    }

    if (cmd === '!topwins' || cmd === '!resetwins') {
      const embed = buildLeaderboardEmbed(data, 'قائمة الأكثر فوزاً (تم التصفير)');
      await message.reply({ embeds: [embed] });

      data.rounds = 0;
      data.wins = {};
      await saveWinsData(data);

      await sendLog(client, `🔄 لوج الفوز: <@${message.author.id}> أرسل قائمة الأكثر فوزاً وصفّر البيانات.`);
    }
  });
}

module.exports = { initWinsSystem };
