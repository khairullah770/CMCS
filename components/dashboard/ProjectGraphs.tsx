import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Project } from "../../lib/types";

export function ProjectGraphs({ projects }: { projects: Project[] }) {
  const status = ["In Progress", "Upcoming", "Completed"].map((name) => ({
    name,
    projects: projects.filter((project) => project.status === name).length,
  }));
  const monthly = [
    { month: "May", projects: 8 },
    { month: "Jun", projects: 11 },
    { month: "Jul", projects: 9 },
    { month: "Aug", projects: 14 },
    { month: "Sep", projects: 12 },
    { month: "Oct", projects: projects.length },
  ];
  const completed = [
    { month: "May", completed: 5 },
    { month: "Jun", completed: 7 },
    { month: "Jul", completed: 6 },
    { month: "Aug", completed: 10 },
    { month: "Sep", completed: 8 },
    {
      month: "Oct",
      completed: projects.filter((project) => project.status === "Completed")
        .length,
    },
  ];
  const departments = Array.from(
    new Set(projects.map((project) => project.department)),
  ).map((department) => ({
    department,
    projects: projects.filter((project) => project.department === department)
      .length,
  }));

  return (
    <section className="project-graphs">
      <article className="panel simple-graph">
        <div className="panel-heading">
          <div>
            <h2>Project status</h2>
            <p>Projects by current status.</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={status} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#f1f5f9" strokeDasharray="3 3" />
            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
            <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
            <Tooltip />
            <Bar dataKey="projects" fill="#2563eb" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </article>
      <article className="panel simple-graph">
        <div className="panel-heading">
          <div>
            <h2>Monthly projects</h2>
            <p>Projects created each month.</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={monthly} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#f1f5f9" strokeDasharray="3 3" />
            <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
            <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
            <Tooltip />
            <Bar dataKey="projects" fill="#2563eb" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </article>
      <article className="panel simple-graph">
        <div className="panel-heading">
          <div>
            <h2>Completed projects</h2>
            <p>Completed projects by month.</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={completed} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#f1f5f9" strokeDasharray="3 3" />
            <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
            <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
            <Tooltip />
            <Bar dataKey="completed" fill="#15803d" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </article>
      <article className="panel simple-graph">
        <div className="panel-heading">
          <div>
            <h2>Department projects</h2>
            <p>Projects assigned by department.</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={departments} layout="vertical" margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid horizontal={false} stroke="#f1f5f9" strokeDasharray="3 3" />
            <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
            <YAxis
              dataKey="department"
              type="category"
              width={75}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: "#64748b" }}
            />
            <Tooltip />
            <Bar dataKey="projects" fill="#2563eb" radius={[0, 6, 6, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </article>
    </section>
  );
}
