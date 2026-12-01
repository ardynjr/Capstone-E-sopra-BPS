const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const AIChatSession = sequelize.define('AIChatSession', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    defaultValue: () => require('uuid').v4(),
  },
  user_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
  },
  title: {
    type: DataTypes.STRING(255),
    allowNull: false,
    defaultValue: 'Percakapan Baru',
  },
  focused_sop_id: {
    type: DataTypes.STRING(36),
    allowNull: true,
  },
  last_message_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
}, {
  tableName: 'ai_chat_sessions',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  charset: 'utf8mb4',
  collate: 'utf8mb4_unicode_ci',
});

module.exports = AIChatSession;
