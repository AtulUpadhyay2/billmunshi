import React from "react";
import { Link } from "react-router-dom";
import BrandLogo from "@/components/BrandLogo";

const MobileLogo = () => (
  <Link to="/" aria-label="Billmunshi home">
    <BrandLogo variant="mark" />
  </Link>
);

export default MobileLogo;
