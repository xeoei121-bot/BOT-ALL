const { EmbedBuilder } = require('discord.js');

const WELCOME_CHANNEL_ID = '1495466678136606942';
const WELCOME_IMAGE_URL = 'https://www.image2url.com/r2/default/gifs/1798214664360-c10ef2b1-b221-4afd-89ea-c3270f9f37ca.gif';

function initWelcomeSystem(client) {
  client.on('guildMemberAdd', async (member) => {
    try {
      const channel = await member.guild.channels.fetch(WELCOME_CHANNEL_ID).catch(() => null);
      if (!channel || !channel.isTextBased()) return;

      const embed = new EmbedBuilder()
        .setColor('#8BB381')
        .setDescription(
          `Welcome to server TITANIUM \n\n${member}\n\n  نورت السيرفر وشرفتنا بانضمامك\n.هنا نعيش جو من المتعة، التفاعل، والإبداع والكل مرحّب فيه\n.تأكد إنك تطّلع على القوانين أول، واحرص تكون مشاركتك إيجابية ومحترمة 🤍`
        )
        .setImage(WELCOME_IMAGE_URL);

      await channel.send({ embeds: [embed] });
    } catch (err) {
      console.error('[welcomeSystem] guildMemberAdd error:', err.message);
    }
  });
}

module.exports = { initWelcomeSystem };
