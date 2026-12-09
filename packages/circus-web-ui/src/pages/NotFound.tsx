import type { FC } from 'react';
import React from 'react';
import { Link } from '@tanstack/react-router';
import Button from '#components/Button.tsx';

const NotFound: FC = () => (
  <div className="page-container">
    <h1>Not Found</h1>
    <p>The page you requested does not exist.</p>
    <Link to="/home">
      <Button>Home</Button>
    </Link>
  </div>
);

export default NotFound;
