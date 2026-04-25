const express = require('express');
const { PrismaClient } = require('@prisma/client');
const cors = require('cors');
require('dotenv').config();
const { CacheService, CACHE_KEYS } = require('./services/cacheService');

const app = express();
const prisma = new PrismaClient();
const cache = new CacheService(30000);

app.use(cors());
app.use(express.json());

function toTaskId(value) {
  const id = Number.parseInt(value, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function handleServerError(res, message, err) {
  console.error(message, err);
  return res.status(500).json({ error: message });
}

function validateTaskPayload(payload, partial = false) {
  const errors = [];
  const normalized = {};

  if (!partial || payload.title !== undefined) {
    if (typeof payload.title !== 'string' || payload.title.trim().length === 0) {
      errors.push('title must be a non-empty string');
    } else {
      normalized.title = payload.title.trim();
    }
  }

  if (!partial || payload.description !== undefined) {
    if (
      typeof payload.description !== 'string' ||
      payload.description.trim().length === 0
    ) {
      errors.push('description must be a non-empty string');
    } else {
      normalized.description = payload.description.trim();
    }
  }

  if (!partial || payload.price !== undefined) {
    const parsedPrice = Number.parseFloat(payload.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      errors.push('price must be a valid non-negative number');
    } else {
      normalized.price = parsedPrice;
    }
  }

  if (partial && Object.keys(normalized).length === 0) {
    errors.push('at least one field must be provided for update');
  }

  return { errors, normalized };
}

// GET /tasks
app.get('/tasks', async (req, res) => {
  try {
    const cachedTasks = cache.get(CACHE_KEYS.tasksList);
    if (Array.isArray(cachedTasks)) {
      return res.status(200).json(cachedTasks);
    }

    const tasks = await prisma.task.findMany({
      orderBy: { createdAt: 'desc' },
    });

    if (Array.isArray(tasks)) {
      cache.set(CACHE_KEYS.tasksList, tasks);
    }

    return res.status(200).json(tasks);
  } catch (err) {
    return handleServerError(res, 'Failed to fetch tasks', err);
  }
});

// GET /tasks/:id
app.get('/tasks/:id', async (req, res) => {
  const id = toTaskId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  try {
    const key = CACHE_KEYS.taskById(id);
    const cachedTask = cache.get(key);
    if (cachedTask && typeof cachedTask === 'object') {
      return res.status(200).json(cachedTask);
    }

    const task = await prisma.task.findUnique({
      where: { id },
    });

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    cache.set(key, task);
    return res.status(200).json(task);
  } catch (err) {
    return handleServerError(res, 'Failed to fetch task', err);
  }
});

// POST /tasks
app.post('/tasks', async (req, res) => {
  const { errors, normalized } = validateTaskPayload(req.body || {});
  if (errors.length > 0) {
    return res.status(400).json({ error: 'Invalid request body', details: errors });
  }

  try {
    const newTask = await prisma.task.create({
      data: normalized,
    });

    cache.delete(CACHE_KEYS.tasksList);
    cache.set(CACHE_KEYS.taskById(newTask.id), newTask);

    return res.status(201).json(newTask);
  } catch (err) {
    return handleServerError(res, 'Failed to create task', err);
  }
});

// PUT /tasks/:id
app.put('/tasks/:id', async (req, res) => {
  const id = toTaskId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  const { errors, normalized } = validateTaskPayload(req.body || {}, true);
  if (errors.length > 0) {
    return res.status(400).json({ error: 'Invalid request body', details: errors });
  }

  try {
    const updatedTask = await prisma.task.update({
      where: { id },
      data: normalized,
    });

    cache.delete(CACHE_KEYS.tasksList);
    cache.set(CACHE_KEYS.taskById(id), updatedTask);

    return res.status(200).json(updatedTask);
  } catch (err) {
    if (err && err.code === 'P2025') {
      return res.status(404).json({ error: 'Task not found' });
    }

    return handleServerError(res, 'Failed to update task', err);
  }
});

// DELETE /tasks/:id
app.delete('/tasks/:id', async (req, res) => {
  const id = toTaskId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  try {
    await prisma.task.delete({
      where: { id },
    });

    cache.delete(CACHE_KEYS.tasksList);
    cache.delete(CACHE_KEYS.taskById(id));

    return res.status(204).send();
  } catch (err) {
    if (err && err.code === 'P2025') {
      return res.status(404).json({ error: 'Task not found' });
    }

    return handleServerError(res, 'Failed to delete task', err);
  }
});

const PORT = Number.parseInt(process.env.PORT, 10) || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
