const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const AIChatMessage = sequelize.define('AIChatMessage', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    defaultValue: () => require('uuid').v4(),
  },
  session_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
  },
  role: {
    type: DataTypes.STRING(20),
    allowNull: false,
  },
  content: {
    type: DataTypes.TEXT('long'),
    allowNull: false,
  },
  sources: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  provider: {
    type: DataTypes.STRING(50),
    allowNull: true,
  },
  model: {
    type: DataTypes.STRING(120),
    allowNull: true,
  },
}, {
  tableName: 'ai_chat_messages',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: false,
  charset: 'utf8mb4',
  collate: 'utf8mb4_unicode_ci',
});

module.exports = AIChatMessage;
