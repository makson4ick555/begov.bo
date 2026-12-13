import { REST, Routes } from 'discord.js';
import { startSchedulers } from '../utils/schedulers.js';

export default {
  name: 'clientReady',
  once: true,
  async execute(client) {
    console.log(`✅ Бот ${client.user.tag} успешно запущен и подключен к Supabase!`);

    const commandsData = client.commands.map((cmd) => cmd.data.toJSON());
    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

    try {
      await rest.put(
        Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
        { body: commandsData }
      );
      console.log(`✅ Слэш-команды (${commandsData.length} шт.) зарегистрированы на сервере.`);
    } catch (error) {
      console.error('❌ Ошибка регистрации команд:', error);
    }

    startSchedulers(client);
  }
};
