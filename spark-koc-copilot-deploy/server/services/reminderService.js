import schedule from 'node-schedule';

const tasks = [];
const triggeredEvents = [];

export function createReminderTask({ publishAt, copyText }) {
  const scheduledDate = new Date(publishAt);

  if (Number.isNaN(scheduledDate.getTime())) {
    throw new Error('提醒时间格式不正确。');
  }

  if (scheduledDate.getTime() <= Date.now()) {
    throw new Error('提醒时间必须晚于当前时间。');
  }

  const task = {
    id: `task_${Date.now()}`,
    publishAt: scheduledDate.toISOString(),
    copyText: String(copyText || '').trim(),
    status: 'scheduled',
    createdAt: new Date().toISOString()
  };

  task.job = schedule.scheduleJob(scheduledDate, () => {
    task.status = 'triggered';
    task.triggeredAt = new Date().toISOString();

    const event = {
      id: task.id,
      publishAt: task.publishAt,
      triggeredAt: task.triggeredAt,
      copyText: task.copyText
    };

    triggeredEvents.push(event);
    console.log('[Reminder Triggered]', JSON.stringify(event, null, 2));
  });

  tasks.push(task);
  return sanitizeTask(task);
}

export function getTasks() {
  return tasks.map(sanitizeTask);
}

export function consumeTriggeredEvents() {
  const events = [...triggeredEvents];
  triggeredEvents.length = 0;
  return events;
}

function sanitizeTask(task) {
  return {
    id: task.id,
    publishAt: task.publishAt,
    copyText: task.copyText,
    status: task.status,
    createdAt: task.createdAt,
    triggeredAt: task.triggeredAt || null
  };
}
