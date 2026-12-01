const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ForumReadState = sequelize.define('ForumReadState', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    defaultValue: () => require('uuid').v4(),
  },
  user_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
  },
  channel_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
  },
  last_read_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
}, {
  tableName: 'forum_read_states',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    {
      unique: true,
      fields: ['user_id', 'channel_id'],
    },
  ],
  charset: 'utf8mb4',
  collate: 'utf8mb4_unicode_ci',
});

module.exports = ForumReadState;
