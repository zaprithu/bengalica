// const express = require("express");
const { Pool } = require("pg");
require("dotenv").config();

// Create a connection pool to our PostgreSQL database
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

// Test the database connection
async function testConnection() {
    try {
        const result = await pool.query("SELECT NOW()");
        console.log("Connected to Neon!");
        console.log("Database time:", result.rows[0].now);
    } catch (error) {
        console.error("Database connection failed:", error.message);
    } finally {
        await pool.end();
    }
}

testConnection();